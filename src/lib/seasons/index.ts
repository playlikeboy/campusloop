/**
 * Pure season helpers. Client-safe: no DB, no clock of their own (callers pass `now`).
 * Dates are India dates, so a season starts and ends at midnight IST everywhere.
 */
import { SEASONS, type SeasonDefinition } from "@/constants/seasons";

const DAY_MS = 86_400_000;
/** India is UTC+5:30 all year. */
const IST_OFFSET_MS = 5.5 * 3_600_000;

export type SeasonSetting = "auto" | "off" | (string & {});
type Now = Date | number;

const ms = (now: Now) => (typeof now === "number" ? now : now.getTime());

/** Midnight IST at the start of an India date (YYYY-MM-DD), as a UTC timestamp. */
export function istDayStart(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d) - IST_OFFSET_MS;
}

/** India date (YYYY-MM-DD) for a timestamp. */
export function istDateKey(now: Now): string {
  return new Date(ms(now) + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** `[start, end)` of a season as UTC timestamps. The last day is included in full. */
export function seasonWindow(season: Pick<SeasonDefinition, "startsAt" | "endsAt">): { start: number; end: number } {
  return { start: istDayStart(season.startsAt), end: istDayStart(season.endsAt) + DAY_MS };
}

export function getSeasonById(id: string | null | undefined, seasons = SEASONS): SeasonDefinition | null {
  if (!id) return null;
  return seasons.find((s) => s.id === id) ?? null;
}

/** Reads the stored admin setting. Anything unknown means "auto". */
export function parseSeasonSetting(raw: string | null | undefined, seasons = SEASONS): SeasonSetting {
  const value = (raw ?? "").trim();
  if (value === "off") return "off";
  return seasons.some((s) => s.id === value) ? value : "auto";
}

/** The season whose dates contain `now`, or null between seasons. */
export function getSeasonByDate(now: Now, seasons = SEASONS): SeasonDefinition | null {
  const t = ms(now);
  for (const season of seasons) {
    const { start, end } = seasonWindow(season);
    if (t >= start && t < end) return season;
  }
  return null;
}

/**
 * The season to show. `override` is the admin setting: "off" shows none, a
 * season id forces that season, "auto" (or nothing, or an unknown id) goes by date.
 */
export function getActiveSeason(
  now: Now,
  override?: SeasonSetting | null,
  seasons = SEASONS
): SeasonDefinition | null {
  if (override === "off") return null;
  if (override && override !== "auto") {
    const forced = getSeasonById(override, seasons);
    if (forced) return forced;
  }
  return getSeasonByDate(now, seasons);
}

/** How far through its dates a season is, 0 to 1. */
export function seasonProgress(season: Pick<SeasonDefinition, "startsAt" | "endsAt">, now: Now): number {
  const { start, end } = seasonWindow(season);
  const t = ms(now);
  if (t <= start) return 0;
  if (t >= end) return 1;
  return (t - start) / (end - start);
}

/** Total days in a season, both ends included. */
export function seasonLengthDays(season: Pick<SeasonDefinition, "startsAt" | "endsAt">): number {
  const { start, end } = seasonWindow(season);
  return Math.round((end - start) / DAY_MS);
}

/**
 * Days left including today: 1 on the last day, 0 once it is over. Before the
 * season starts it is the full length.
 */
export function daysLeft(season: Pick<SeasonDefinition, "startsAt" | "endsAt">, now: Now): number {
  const { start, end } = seasonWindow(season);
  const t = Math.max(ms(now), start);
  if (t >= end) return 0;
  return Math.ceil((end - t) / DAY_MS);
}

/** "12 days left", "Last day", "Ended". */
export function daysLeftLabel(season: Pick<SeasonDefinition, "startsAt" | "endsAt">, now: Now): string {
  const n = daysLeft(season, now);
  if (n <= 0) return "Ended";
  if (n === 1) return "Last day";
  return `${n} days left`;
}

/** The next season to start after `now`, skipping `currentId`. */
export function getNextSeason(now: Now, currentId?: string | null, seasons = SEASONS): SeasonDefinition | null {
  const t = ms(now);
  const current = getSeasonById(currentId, seasons);
  // After a forced season, "next" still means next on the calendar.
  const after = current ? Math.max(t, seasonWindow(current).start) : t;
  return (
    seasons
      .filter((s) => s.id !== currentId && seasonWindow(s).start > after)
      .sort((a, b) => seasonWindow(a).start - seasonWindow(b).start)[0] ?? null
  );
}

export type SeasonStatus = "live" | "upcoming" | "ended";

export function seasonStatus(season: Pick<SeasonDefinition, "startsAt" | "endsAt">, now: Now): SeasonStatus {
  const { start, end } = seasonWindow(season);
  const t = ms(now);
  return t < start ? "upcoming" : t >= end ? "ended" : "live";
}

export interface ChallengeProgress {
  id: string;
  count: number;
  target: number;
  done: boolean;
  /** 0 to 1, capped. */
  ratio: number;
}

/** Turns raw metric counts into per-challenge progress. Missing counts are 0. */
export function challengeProgress(
  season: Pick<SeasonDefinition, "challenges">,
  counts: Partial<Record<string, number>>
): ChallengeProgress[] {
  return season.challenges.map((c) => {
    const count = Math.max(0, Math.floor(counts[c.metric] ?? 0));
    const shown = Math.min(count, c.target);
    return { id: c.id, count: shown, target: c.target, done: count >= c.target, ratio: c.target > 0 ? shown / c.target : 1 };
  });
}
