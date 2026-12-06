/** Period keys (IST) for once-per-day / week / month perk limits. Pure. */

const IST_OFFSET_MS = 5.5 * 3_600_000;

function istParts(now: Date): { y: number; m: number; d: number } {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return { y: ist.getUTCFullYear(), m: ist.getUTCMonth() + 1, d: ist.getUTCDate() };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-12-06" in IST. */
export function istDayKey(now: Date = new Date()): string {
  const { y, m, d } = istParts(now);
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** "2026-12" in IST. */
export function istMonthKey(now: Date = new Date()): string {
  const { y, m } = istParts(now);
  return `${y}-${pad(m)}`;
}

/** ISO-8601 week in IST, e.g. "2026-W49". Weeks start Monday. */
export function istWeekKey(now: Date = new Date()): string {
  const { y, m, d } = istParts(now);
  const date = new Date(Date.UTC(y, m - 1, d));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${pad(week)}`;
}
