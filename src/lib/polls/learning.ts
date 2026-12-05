/**
 * Picks when to post and which kind of poll, learning from votes.
 * Epsilon-greedy: 80% of days use the best-known (kind, hour) for the
 * platform, 20% explore a random one. Pure: the caller passes the stats and
 * a random source, so every branch is unit tested.
 */

import { type BankPoll, type PollKind, type PollPlatform, pollsFor } from "./bank";

export const EPSILON = 0.2;
export const POLL_KINDS: PollKind[] = ["fun", "research", "study"];
/** Allowed IST posting hours. 21 means 21:00-21:30 only. */
export const POLL_HOURS = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
export const NO_REPEAT_DAYS = 60;

export interface SlotStat {
  kind: PollKind;
  /** IST hour the poll was posted. */
  hour: number;
  platform: PollPlatform;
  polls: number;
  votes: number;
}

export type Rng = () => number;

export interface Choice {
  kind: PollKind;
  hour: number;
  explored: boolean;
}

/** Mean votes per poll for one (kind, hour). Unknown slots score 0. */
export function slotScore(stats: SlotStat[], platform: PollPlatform, kind: PollKind, hour: number): number {
  const row = stats.find((s) => s.platform === platform && s.kind === kind && s.hour === hour);
  return row && row.polls > 0 ? row.votes / row.polls : 0;
}

function randomOf<T>(items: T[], rng: Rng): T {
  return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
}

/** 80%: the best (kind, hour) seen so far; 20% (or no data yet): a random one. */
export function chooseSlot(stats: SlotStat[], platform: PollPlatform, rng: Rng, epsilon = EPSILON): Choice {
  const known = stats.filter((s) => s.platform === platform && s.polls > 0);
  if (known.length === 0 || rng() < epsilon) {
    return { kind: randomOf(POLL_KINDS, rng), hour: randomOf(POLL_HOURS, rng), explored: true };
  }
  let best = known[0];
  for (const s of known) {
    if (s.votes / s.polls > best.votes / best.polls) best = s;
  }
  return { kind: best.kind, hour: best.hour, explored: false };
}

/**
 * A poll of `kind` for `platform` not run in the last 60 days. Falls back to
 * any kind when every poll of that kind ran recently; null when all did.
 */
export function pickPoll(platform: PollPlatform, kind: PollKind, recentIds: ReadonlySet<string>, rng: Rng): BankPoll | null {
  const fresh = pollsFor(platform).filter((p) => !recentIds.has(p.id));
  const ofKind = fresh.filter((p) => p.kind === kind);
  const pool = ofKind.length > 0 ? ofKind : fresh;
  return pool.length > 0 ? randomOf(pool, rng) : null;
}

/** The UTC instant for an IST wall-clock time on an IST calendar date (YYYY-MM-DD). */
export function istToUtc(istDate: string, hour: number, minute: number): Date {
  const [y, m, d] = istDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, hour, minute) - 330 * 60 * 1000);
}

export function istDateOf(now: Date): string {
  return new Date(now.getTime() + 330 * 60 * 1000).toISOString().slice(0, 10);
}

export function istHourOf(at: Date): number {
  return new Date(at.getTime() + 330 * 60 * 1000).getUTCHours();
}

/** A random minute inside the chosen hour, never past 21:30 IST. */
export function scheduledAt(istDate: string, hour: number, rng: Rng): Date {
  const maxMinute = hour >= 21 ? 30 : 59;
  return istToUtc(istDate, hour, Math.floor(rng() * (maxMinute + 1)));
}
