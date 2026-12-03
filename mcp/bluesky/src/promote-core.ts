/**
 * One promoter run, used by the scheduled GitHub Action and the MCP
 * `run_promoter` tool:
 *
 *  1. Engage: like replies, mentions and quotes aimed at us, follow back new
 *     followers. Only unread notifications, then mark them read.
 *  2. Share: post one CampusLoop page (article, event, game, college, study
 *     material or season page) with a link card, never one we shared before,
 *     and never within MIN_GAP_HOURS of our last post.
 *
 * Deliberately left out: mass following, unsolicited replies or DMs, and
 * liking strangers' posts. Bluesky's rules treat those as spam and suspend
 * accounts that automate them.
 */
import { compose, getAgent, myDid, SITE } from "./bsky";

export type Kind = "articles" | "events" | "games" | "colleges" | "academics" | "season";

const MIN_GAP_HOURS = 3;
const MAX_FOLLOW_BACKS = 25;

/** Rotation by UTC hour/day so a day's runs share different kinds of page. */
const ROTATION: Kind[] = ["articles", "events", "games", "articles", "academics", "colleges", "season"];

const SEASON_PAGES = [`${SITE}/play/season`, `${SITE}/play/games`, `${SITE}/play`, `${SITE}/products`];

const TAGS: Record<Kind, string> = {
  articles: "#CollegeLife #Students",
  events: "#CollegeFest #CampusEvents",
  games: "#BrowserGames #FreeGames",
  colleges: "#CollegeLife #India",
  academics: "#StudyTips #Exams",
  season: "#CollegeLife #Students",
};

const LEADS: Record<Kind, string[]> = {
  articles: ["New read for students:", "Worth a read before your next semester:", "From the CampusLoop blog:"],
  events: ["Campus event coming up:", "Fest season pick:", "On the CampusLoop events board:"],
  games: ["Study break? Play this free in your browser, no download:", "Free browser game for the next free period:"],
  colleges: ["Is your college on CampusLoop?", "Campus page:"],
  academics: ["Notes and past papers, free:", "Exam prep from fellow students:"],
  season: ["Winter Lights is live on CampusLoop: daily challenges, games and a campus feed.", "What's happening on CampusLoop this season:"],
};

export interface PromoteResult {
  dryRun: boolean;
  liked: string[];
  followedBack: string[];
  shared: { kind: Kind; url: string; text: string; postUrl?: string } | null;
  skipped?: string;
}

function pick<T>(items: T[], seed: number): T {
  return items[Math.abs(seed) % items.length];
}

function normalize(url: string): string {
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}`.replace(/\/$/, "");
  } catch {
    return url;
  }
}

async function sitemapUrls(kind: Kind): Promise<string[]> {
  if (kind === "season") return SEASON_PAGES;
  const res = await fetch(`${SITE}/sitemaps/${kind}.xml`, { headers: { "User-Agent": "CampusLoopBot/1.0" } });
  if (!res.ok) return [];
  const xml = await res.text();
  const entries = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => ({
    loc: m[1].match(/<loc>([^<]+)<\/loc>/)?.[1]?.trim() ?? "",
    lastmod: m[1].match(/<lastmod>([^<]+)<\/lastmod>/)?.[1] ?? "",
  }));
  // Newest first, then keep the freshest 300 so shares stay current.
  return entries
    .filter((e) => e.loc)
    .sort((a, b) => b.lastmod.localeCompare(a.lastmod))
    .slice(0, 300)
    .map((e) => e.loc);
}

/** URLs we already shared, read from our own recent posts (link cards and links in text). */
async function alreadyShared(): Promise<{ urls: Set<string>; lastPostAt: number }> {
  const agent = await getAgent();
  const feed = await agent.getAuthorFeed({ actor: await myDid(), limit: 100, filter: "posts_no_replies" });
  const urls = new Set<string>();
  let lastPostAt = 0;
  for (const item of feed.data.feed) {
    const post = item.post as any;
    if (post.author?.did !== agent.session?.did) continue;
    const at = Date.parse(post.record?.createdAt ?? "");
    if (at > lastPostAt) lastPostAt = at;
    const ext = post.embed?.external?.uri ?? post.embed?.media?.external?.uri;
    if (ext) urls.add(normalize(ext));
    for (const f of post.record?.facets ?? []) {
      for (const feat of f.features ?? []) if (feat.uri) urls.add(normalize(feat.uri));
    }
  }
  return { urls, lastPostAt };
}

function buildText(kind: Kind, title: string, description: string, link: string, seed: number): string {
  const lead = pick(LEADS[kind], seed);
  const cleanTitle = title.replace(/\s*[|·–-]\s*CampusLoop\s*$/i, "").trim();
  const tags = TAGS[kind];
  const head = kind === "season" ? lead : `${lead} ${cleanTitle}`;
  // 300-grapheme limit: keep the link and tags, trim the description to fit.
  const fixed = `${head}\n\n\n\n${link}\n${tags}`;
  const room = 290 - [...fixed].length;
  // "@college.edu" in a description would turn into a broken @mention.
  let desc = description.replace(/\s+/g, " ").replace(/@(?=\S)/g, "").trim();
  if (room < 20) desc = "";
  else if ([...desc].length > room) desc = `${[...desc].slice(0, room - 1).join("").replace(/\s+\S*$/, "")}…`;
  return desc ? `${head}\n\n${desc}\n\n${link}\n${tags}` : `${head}\n\n${link}\n${tags}`;
}

async function engage(dryRun: boolean): Promise<{ liked: string[]; followedBack: string[] }> {
  const agent = await getAgent();
  const res = await agent.listNotifications({ limit: 100 });
  const liked: string[] = [];
  const followedBack: string[] = [];
  for (const n of res.data.notifications) {
    if (n.isRead) continue;
    if (n.reason === "reply" || n.reason === "mention" || n.reason === "quote") {
      if (!dryRun) await agent.like(n.uri, n.cid).catch(() => undefined);
      liked.push(`${n.reason} from @${n.author.handle}`);
    } else if (n.reason === "follow" && !n.author.viewer?.following && followedBack.length < MAX_FOLLOW_BACKS) {
      if (!dryRun) await agent.follow(n.author.did).catch(() => undefined);
      followedBack.push(`@${n.author.handle}`);
    }
  }
  if (!dryRun && res.data.notifications.some((n) => !n.isRead)) await agent.updateSeenNotifications();
  return { liked, followedBack };
}

export async function promote(options: { dryRun?: boolean; kind?: Kind; now?: Date } = {}): Promise<PromoteResult> {
  const dryRun = options.dryRun ?? false;
  const now = options.now ?? new Date();
  const { liked, followedBack } = await engage(dryRun);
  const result: PromoteResult = { dryRun, liked, followedBack, shared: null };

  const { urls: shared, lastPostAt } = await alreadyShared();
  if (!options.kind && now.getTime() - lastPostAt < MIN_GAP_HOURS * 3600_000) {
    result.skipped = `Last post was under ${MIN_GAP_HOURS}h ago.`;
    return result;
  }

  const seed = Math.floor(now.getTime() / 3600_000);
  const start = options.kind ? ROTATION.indexOf(options.kind) : seed % ROTATION.length;
  // Fall through the rotation if one kind has nothing new to share.
  for (let step = 0; step < ROTATION.length; step++) {
    const kind = options.kind && step === 0 ? options.kind : ROTATION[(start + step) % ROTATION.length];
    const fresh = (await sitemapUrls(kind)).filter((u) => !shared.has(normalize(u)));
    if (fresh.length === 0) continue;
    // Favour the newest pages, with variety: pick within the first 40.
    const url = pick(fresh.slice(0, 40), seed * 7919);
    const { fetchPageMeta } = await import("./bsky");
    const meta = await fetchPageMeta(url);
    const link = `${url}${url.includes("?") ? "&" : "?"}ref=bluesky`;
    const text = buildText(kind, meta.title, meta.description, link, seed);
    result.shared = { kind, url, text };
    if (!dryRun) {
      const posted = await compose({ text, linkCard: link });
      result.shared.postUrl = posted.url;
    }
    return result;
  }
  result.skipped = "Nothing new to share.";
  return result;
}
