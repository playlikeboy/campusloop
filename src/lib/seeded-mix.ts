/**
 * How seeded (demo) posts mix into a feed page. Pure, so the rules are
 * unit-tested without a database (see seeded-mix.test.ts):
 *
 * - At most one seeded post in every `period` items (ratio 0.2 = 1 in 5).
 *   Seeded posts only sit at positions period, 2*period, ..., so any run of
 *   `period` consecutive items holds at most one.
 * - Every real post from the last 48 hours on the page comes before the first
 *   seeded post.
 * - Seeded posts never pad a page: once real posts run out, the page ends.
 */

export const FRESH_REAL_HOURS = 48;

/** Positions between seeded posts; Infinity when seeded posts are off. */
export function seededPeriod(ratio: number): number {
  if (!Number.isFinite(ratio) || ratio <= 0) return Number.POSITIVE_INFINITY;
  return Math.max(1, Math.round(1 / Math.min(1, ratio)));
}

/** How many seeded posts a page of `limit` items may hold, and how many real posts fill the rest. */
export function seededPageSplit(limit: number, ratio: number): { seeded: number; real: number } {
  const period = seededPeriod(ratio);
  const seeded = Number.isFinite(period) ? Math.floor(limit / period) : 0;
  return { seeded, real: limit - seeded };
}

export interface MixablePost {
  createdAt: Date | string | null | undefined;
}

function timeOf(value: MixablePost["createdAt"]): number {
  if (!value) return 0;
  const t = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(t) ? t : 0;
}

/**
 * Interleaves seeded posts into an already ranked list of real posts. Real
 * order is kept. Returns at most `limit` items.
 */
export function interleaveSeeded<T extends MixablePost>(
  real: T[],
  seeded: T[],
  options: { ratio: number; limit: number; now?: Date; freshHours?: number }
): T[] {
  const period = seededPeriod(options.ratio);
  const limit = Math.max(0, Math.floor(options.limit));
  if (!Number.isFinite(period) || seeded.length === 0) return real.slice(0, limit);

  const freshSince = (options.now ?? new Date()).getTime() - (options.freshHours ?? FRESH_REAL_HOURS) * 3_600_000;
  let lastFresh = -1;
  for (let i = 0; i < real.length; i++) if (timeOf(real[i].createdAt) >= freshSince) lastFresh = i;

  const out: T[] = [];
  let ri = 0;
  let si = 0;
  while (out.length < limit && ri < real.length) {
    const position = out.length + 1;
    if (position % period === 0 && si < seeded.length && ri > lastFresh) out.push(seeded[si++]);
    else out.push(real[ri++]);
  }
  return out;
}
