import { istDate, istTime } from "@/lib/dates/ist-date";
import { formatDate } from "@/lib/dates/locale-format";

/**
 * When an episode may be watched, and by whom. Pure functions: the server uses them
 * to decide, the browser uses the same ones to draw the page.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** Members get an episode this long before Instagram. */
export const EARLY_MS = DAY_MS;

export interface Timed {
  at: string;
  /** The video exists. False while the episode is still being made. */
  ready: boolean;
}

/**
 * - `open`: out, everybody can watch.
 * - `early`: not out, this member can watch.
 * - `join`: not out, a member could watch.
 * - `wait`: not out, nobody can watch yet.
 * - `late`: its time has passed and the video is not there.
 */
export type Access = "open" | "early" | "join" | "wait" | "late";

export function decideAccess({ at, ready, isMember, now }: Timed & { isMember: boolean; now: number }): Access {
  const out = Date.parse(at);
  if (now >= out) return ready ? "open" : "late";
  if (!ready || now < out - EARLY_MS) return "wait";
  return isMember ? "early" : "join";
}

export type EpisodeState = "out" | "late" | "next" | "coming";

/** The state of each episode. Only the first one that has not come out yet is `next`. */
export function episodeStates(episodes: readonly Timed[], now: number): EpisodeState[] {
  const next = episodes.findIndex((episode) => now < Date.parse(episode.at));
  return episodes.map((episode, i) => {
    if (now >= Date.parse(episode.at)) return episode.ready ? "out" : "late";
    return i === next ? "next" : "coming";
  });
}

/** The day in India as a number, so that two days can be subtracted. India has no summer time. */
function indiaDay(ms: number): number {
  return Math.floor((ms + 5.5 * HOUR_MS) / DAY_MS);
}

/** "today at 9:05 pm", "tomorrow at 9:05 pm" or "Fri, 1 Jan at 9:05 pm", in India time. */
export function whenLabel(at: string, now: number): string {
  const days = indiaDay(Date.parse(at)) - indiaDay(now);
  const day = days === 0 ? "today" : days === 1 ? "tomorrow" : istDate(at, { weekday: "short" });
  return `${day} at ${istTime(at)}`;
}

/** Between five in the afternoon and four in the morning "tonight" is true, else it is "today". */
export function joinLabel(now: number): string {
  const hour = Math.floor(((now + 5.5 * HOUR_MS) % DAY_MS) / HOUR_MS);
  return hour >= 17 || hour < 4 ? "Join to watch it tonight" : "Join to watch it today";
}

/** "Every day at 9:05 pm" when the episodes really come out like that, else null. */
export function rhythmLabel(episodes: readonly Timed[]): string | null {
  if (episodes.length < 2) return null;
  const times = episodes.map((episode) => Date.parse(episode.at));
  const daily = times.every((time, i) => i === 0 || time - times[i - 1] === DAY_MS);
  return daily ? `Every day at ${istTime(times[0])}` : null;
}

/** "1 Jan 2027", for a line of details. */
export function dayLabel(at: string): string {
  return formatDate(at, { year: true }) ?? "";
}
