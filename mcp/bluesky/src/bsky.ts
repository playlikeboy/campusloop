/**
 * Shared Bluesky client for the MCP server and the scheduled promoter.
 *
 * Credentials come from the environment (BLUESKY_HANDLE, BLUESKY_PASSWORD),
 * falling back to the repo root .env so `bun mcp/bluesky/src/index.ts` works
 * from anywhere. Locally the session is cached in .session.json (gitignored)
 * because Bluesky rate-limits logins (30 per 5 minutes, 300 per day).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { AtpAgent, type AtpSessionData, RichText } from "@atproto/api";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT_ENV = join(HERE, "..", "..", "..", ".env");
const SESSION_FILE = join(HERE, "..", ".session.json");

export const SERVICE = process.env.BLUESKY_SERVICE || "https://bsky.social";
export const SITE = "https://campusloop.space";

function loadRootEnv(): void {
  if (!existsSync(ROOT_ENV)) return;
  for (const line of readFileSync(ROOT_ENV, "utf8").split("\n")) {
    const m = line.match(/^\s*(BLUESKY_[A-Z_]+)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]]) continue;
    process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

let agentPromise: Promise<AtpAgent> | null = null;

/** Logged-in agent, created once per process. */
export function getAgent(): Promise<AtpAgent> {
  agentPromise ??= login();
  return agentPromise;
}

async function login(): Promise<AtpAgent> {
  loadRootEnv();
  const identifier = process.env.BLUESKY_HANDLE;
  const password = process.env.BLUESKY_PASSWORD;
  if (!identifier || !password) throw new Error("Set BLUESKY_HANDLE and BLUESKY_PASSWORD (repo .env or environment).");

  const agent = new AtpAgent({
    service: SERVICE,
    persistSession: (_evt, session) => {
      if (session && !process.env.CI) {
        try {
          writeFileSync(SESSION_FILE, JSON.stringify(session), { mode: 0o600 });
        } catch {
          // Caching is a convenience only.
        }
      }
    },
  });

  if (!process.env.CI && existsSync(SESSION_FILE)) {
    try {
      const saved = JSON.parse(readFileSync(SESSION_FILE, "utf8")) as AtpSessionData;
      if (saved.handle === identifier || saved.email === identifier) {
        await agent.resumeSession(saved);
        return agent;
      }
    } catch {
      // Expired or corrupt session: fall through to a fresh login.
    }
  }
  await agent.login({ identifier, password });
  return agent;
}

/** Agent that talks to the DM service (chat.bsky.*). */
export async function getChatAgent(): Promise<AtpAgent> {
  const agent = await getAgent();
  return agent.withProxy("bsky_chat", "did:web:api.bsky.chat") as AtpAgent;
}

export async function myDid(): Promise<string> {
  const agent = await getAgent();
  if (!agent.session) throw new Error("Not logged in");
  return agent.session.did;
}

/** Accepts an at:// URI or a bsky.app post URL and returns the at:// URI. */
export async function toAtUri(input: string): Promise<string> {
  if (input.startsWith("at://")) return input;
  const m = input.match(/bsky\.app\/profile\/([^/]+)\/post\/([^/?#]+)/);
  if (!m) throw new Error(`Not a post URI or bsky.app URL: ${input}`);
  let did = m[1];
  if (!did.startsWith("did:")) {
    const agent = await getAgent();
    did = (await agent.resolveHandle({ handle: did })).data.did;
  }
  return `at://${did}/app.bsky.feed.post/${m[2]}`;
}

export function webUrl(uri: string, handle?: string): string {
  const m = uri.match(/^at:\/\/([^/]+)\/app\.bsky\.feed\.post\/(.+)$/);
  return m ? `https://bsky.app/profile/${handle ?? m[1]}/post/${m[2]}` : uri;
}

/** Post ref (uri + cid) for replies, quotes, likes and reposts. */
export async function postRef(input: string): Promise<{ uri: string; cid: string }> {
  const agent = await getAgent();
  const uri = await toAtUri(input);
  const res = await agent.getPosts({ uris: [uri] });
  const post = res.data.posts[0];
  if (!post) throw new Error(`Post not found: ${uri}`);
  return { uri: post.uri, cid: post.cid };
}

export async function uploadImageFromUrl(url: string): Promise<{ blob: unknown; mime: string } | null> {
  const res = await fetch(url, { headers: { "User-Agent": "CampusLoopBot/1.0 (+https://campusloop.space)" } });
  if (!res.ok) return null;
  const mime = (res.headers.get("content-type") || "image/jpeg").split(";")[0];
  if (!mime.startsWith("image/")) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  // Bluesky rejects blobs over ~1 MB for images.
  if (bytes.byteLength > 976_000) return null;
  const agent = await getAgent();
  const up = await agent.uploadBlob(bytes, { encoding: mime });
  return { blob: up.data.blob, mime };
}

export interface PageMeta {
  url: string;
  title: string;
  description: string;
  image: string | null;
}

function decode(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

/** Reads Open Graph tags so a post can carry a link card. */
export async function fetchPageMeta(url: string): Promise<PageMeta> {
  const res = await fetch(url, { headers: { "User-Agent": "CampusLoopBot/1.0 (+https://campusloop.space)" } });
  const html = res.ok ? await res.text() : "";
  const meta = (prop: string) => {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']`, "i");
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, "i");
    return decode(html.match(re)?.[1] ?? html.match(re2)?.[1] ?? "");
  };
  const title = meta("og:title") || decode(html.match(/<title>([^<]*)<\/title>/i)?.[1] ?? "") || url;
  const image = meta("og:image");
  return {
    url,
    title,
    description: meta("og:description") || meta("description"),
    image: image ? new URL(image, url).toString() : null,
  };
}

export interface ComposeInput {
  text: string;
  replyTo?: string;
  quote?: string;
  linkCard?: string;
  imageUrls?: string[];
  imageAlts?: string[];
  langs?: string[];
}

/** Creates a post with detected links, mentions and hashtags, plus optional embeds. */
export async function compose(input: ComposeInput): Promise<{ uri: string; cid: string; url: string }> {
  const agent = await getAgent();
  const rt = new RichText({ text: input.text });
  await rt.detectFacets(agent);
  if (rt.graphemeLength > 300) throw new Error(`Post is ${rt.graphemeLength} characters; the limit is 300.`);

  const record: Record<string, unknown> = {
    text: rt.text,
    facets: rt.facets,
    langs: input.langs ?? ["en"],
    createdAt: new Date().toISOString(),
  };

  if (input.replyTo) {
    const parent = await postRef(input.replyTo);
    const thread = await agent.getPostThread({ uri: parent.uri, depth: 0, parentHeight: 0 });
    const node = thread.data.thread as { post?: { record?: { reply?: { root?: { uri: string; cid: string } } } } };
    const root = node.post?.record?.reply?.root ?? parent;
    record.reply = { root, parent };
  }

  let media: Record<string, unknown> | undefined;
  if (input.imageUrls?.length) {
    const images = [];
    for (const [i, url] of input.imageUrls.slice(0, 4).entries()) {
      const up = await uploadImageFromUrl(url);
      if (up) images.push({ image: up.blob, alt: input.imageAlts?.[i] ?? "" });
    }
    if (images.length) media = { $type: "app.bsky.embed.images", images };
  } else if (input.linkCard) {
    const page = await fetchPageMeta(input.linkCard);
    const external: Record<string, unknown> = {
      uri: input.linkCard,
      title: page.title.slice(0, 300),
      description: page.description.slice(0, 1000),
    };
    if (page.image) {
      const thumb = await uploadImageFromUrl(page.image).catch(() => null);
      if (thumb) external.thumb = thumb.blob;
    }
    media = { $type: "app.bsky.embed.external", external };
  }

  if (input.quote) {
    const quoted = await postRef(input.quote);
    record.embed = media
      ? { $type: "app.bsky.embed.recordWithMedia", record: { record: quoted }, media }
      : { $type: "app.bsky.embed.record", record: quoted };
  } else if (media) {
    record.embed = media;
  }

  const res = await agent.post(record as Parameters<AtpAgent["post"]>[0]);
  return { uri: res.uri, cid: res.cid, url: webUrl(res.uri, agent.session?.handle) };
}

const VIDEO_SERVICE = "https://video.bsky.app";

/**
 * Uploads a video through Bluesky's video service (transcoding, limits) and
 * returns the processed blob for an app.bsky.embed.video embed.
 */
export async function uploadVideo(bytes: Uint8Array, name = "video.mp4"): Promise<unknown> {
  const agent = await getAgent();
  const pds = new URL(String((agent as unknown as { pdsUrl?: URL }).pdsUrl ?? agent.dispatchUrl)).host;
  const auth = await agent.com.atproto.server.getServiceAuth({
    aud: `did:web:${pds}`,
    lxm: "com.atproto.repo.uploadBlob",
    exp: Math.floor(Date.now() / 1000) + 60 * 30,
  });
  const url = new URL(`${VIDEO_SERVICE}/xrpc/app.bsky.video.uploadVideo`);
  url.searchParams.set("did", await myDid());
  url.searchParams.set("name", name);
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${auth.data.token}`, "Content-Type": "video/mp4" },
    body: new Blob([bytes as BlobPart], { type: "video/mp4" }),
  });
  const job = (await res.json()) as { jobId?: string; jobStatus?: { jobId: string }; error?: string; message?: string };
  const jobId = job.jobId ?? job.jobStatus?.jobId;
  if (!jobId) throw new Error(`Video upload failed: ${job.error ?? res.status} ${job.message ?? ""}`);

  const video = new AtpAgent({ service: VIDEO_SERVICE });
  for (let i = 0; i < 120; i++) {
    const { data } = await video.app.bsky.video.getJobStatus({ jobId });
    const s = data.jobStatus;
    if (s.blob) return s.blob;
    if (s.state === "JOB_STATE_FAILED") throw new Error(`Video processing failed: ${s.error ?? s.message ?? "unknown"}`);
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("Video processing timed out");
}

/** Publishes a post with an uploaded video (max 3 minutes, 100 MB). */
export async function postVideo(input: {
  text: string;
  bytes: Uint8Array;
  alt?: string;
  width?: number;
  height?: number;
  langs?: string[];
}): Promise<{ uri: string; cid: string; url: string }> {
  const agent = await getAgent();
  const rt = new RichText({ text: input.text });
  await rt.detectFacets(agent);
  if (rt.graphemeLength > 300) throw new Error(`Post is ${rt.graphemeLength} characters; the limit is 300.`);
  const blob = await uploadVideo(input.bytes);
  const embed: Record<string, unknown> = { $type: "app.bsky.embed.video", video: blob, alt: (input.alt ?? "").slice(0, 1000) };
  if (input.width && input.height) embed.aspectRatio = { width: input.width, height: input.height };
  const res = await agent.post({
    text: rt.text,
    facets: rt.facets,
    langs: input.langs ?? ["en"],
    embed,
    createdAt: new Date().toISOString(),
  } as Parameters<AtpAgent["post"]>[0]);
  return { uri: res.uri, cid: res.cid, url: webUrl(res.uri, agent.session?.handle) };
}
