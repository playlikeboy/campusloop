import "server-only";
import { type Episode, type Manifest, parseManifest, type Show } from "@/lib/originals/manifest";
import { episodeStates } from "@/lib/originals/schedule";
import { coverPath, type EpisodeView, posterPath, type ShowView } from "@/lib/originals/view";
import { originalsKey, originalsManifestUrl } from "@/server/platform/originals-env";
import { openSealed } from "./sealed";
import snapshot from "./snapshot.json";

/**
 * Reads the published episode plan. It is kept for a minute in memory and for five minutes
 * in the Next.js data cache, which also keeps serving the old copy while GitHub is down.
 * When nothing at all can be read, the plan that is bundled with the site takes over.
 */

const MEMORY_MS = 60_000;
const REVALIDATE_SECONDS = 300;
const TIMEOUT_MS = 4000;
/** Files may only come from our own public repositories. */
const FILE_HOSTS = ["https://github.com/campusloop-space/", "https://raw.githubusercontent.com/campusloop-space/"];

let memory: { manifest: Manifest; until: number } | null = null;

async function fetchManifest(): Promise<Manifest> {
  const res = await fetch(originalsManifestUrl(), {
    next: { revalidate: REVALIDATE_SECONDS },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`the manifest answered ${res.status}`);
  return parseManifest(await res.json());
}

export async function readManifest(now = Date.now()): Promise<Manifest> {
  if (memory && now < memory.until) return memory.manifest;
  let manifest: Manifest;
  try {
    manifest = await fetchManifest();
  } catch (error) {
    console.error("[originals] could not read the plan, using the last good copy:", error);
    manifest = memory?.manifest ?? parseManifest(snapshot);
  }
  memory = { manifest, until: now + MEMORY_MS };
  return manifest;
}

/** True for a file in our own repositories, or next to a manifest that a local test serves. */
export function isAllowedFile(url: string): boolean {
  if (url.includes("..") || url.includes("\\")) return false;
  const besideManifest = originalsManifestUrl().replace(/[^/]*$/, "");
  return [...FILE_HOSTS, besideManifest].some((prefix) => url.startsWith(prefix));
}

/**
 * The address of a video. It never leaves the server. Before the release only the sealed
 * address counts, so a plan that shows an address too soon opens nothing.
 */
export async function videoFile(episode: Episode, now: number): Promise<string | null> {
  const key = originalsKey();
  const opened = episode.early && key ? await openSealed(episode.early, key) : null;
  const url = opened ?? (now >= Date.parse(episode.at) ? episode.video : null);
  return url && isAllowedFile(url) ? url : null;
}

export interface EpisodeRecord {
  show: Show;
  episode: Episode;
}

export async function findEpisode(slug: string, number: string): Promise<EpisodeRecord | null> {
  const show = (await readManifest()).shows.find((entry) => entry.slug === slug);
  const episode = show?.episodes.find((entry) => String(entry.number) === number);
  return show && episode ? { show, episode } : null;
}

async function showView(show: Show, now: number): Promise<ShowView> {
  const timed = await Promise.all(
    show.episodes.map(async (episode) => ({ at: episode.at, ready: (await videoFile(episode, now)) !== null }))
  );
  const states = episodeStates(timed, now);
  const episodes = show.episodes.map((episode, i): EpisodeView => {
    // Later episodes show their title and their day. Their text and cover would give the story away.
    const hidden = states[i] === "coming";
    return {
      ...timed[i],
      number: episode.number,
      title: episode.title,
      hook: hidden ? "" : episode.hook,
      text: hidden ? "" : episode.text,
      seconds: episode.seconds,
      cover: !hidden && episode.cover ? coverPath(show.slug, episode.number) : null,
      instagram: states[i] === "out" ? episode.instagram : null,
    };
  });
  const { slug, title, genre, promise, about, season, total } = show;
  return { slug, title, genre, promise, about, season, total, poster: show.poster ? posterPath(slug) : null, episodes };
}

/** All shows as the pages may see them: no address of any file. */
export async function readShows(now = Date.now()): Promise<ShowView[]> {
  const { shows } = await readManifest(now);
  return Promise.all(shows.map((show) => showView(show, now)));
}

/** Tests start without a remembered plan. */
export function forgetManifest(): void {
  memory = null;
}
