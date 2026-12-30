/** Pure shaping helpers for the Pro profile insights page. */

export interface DailyCount {
  day: string;
  count: number;
}

/** "YYYY-MM-DD" in IST. */
export function istDay(value: Date): string {
  return new Date(value.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * One entry per IST day for the last `days` days (oldest first), filling days
 * with no rows with 0, so the chart never skips a day.
 */
export function fillDailySeries(rows: DailyCount[], days: number, now: Date): DailyCount[] {
  const byDay = new Map(rows.map((r) => [r.day, Number(r.count) || 0]));
  const out: DailyCount[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = istDay(new Date(now.getTime() - i * 86_400_000));
    out.push({ day, count: byDay.get(day) ?? 0 });
  }
  return out;
}

/** Percent change from `before` to `after`, null when there is no base to compare. */
export function percentChange(before: number, after: number): number | null {
  if (before <= 0) return null;
  return Math.round(((after - before) / before) * 100);
}

/** Short post label for the top-posts list: title, else the first line of the body. */
export function postLabel(post: { title?: string | null; body?: string | null }, max = 80): string {
  const raw = (post.title?.trim() || post.body?.trim() || "Untitled post").replace(/\s+/g, " ");
  return raw.length > max ? `${raw.slice(0, max - 1)}…` : raw;
}
