/**
 * Pure metric maths for the admin overview. No database, no React: every
 * function here is unit-tested in metrics.test.ts and called by
 * src/app/admin/_lib/overview-queries.ts after one SQL round trip.
 */

export const PERIODS = ["24h", "7d", "30d", "90d"] as const;
export type Period = (typeof PERIODS)[number];

/** Length of each period in days. 24h is one day. */
export const PERIOD_DAYS: Record<Period, number> = { "24h": 1, "7d": 7, "30d": 30, "90d": 90 };

export function parsePeriod(value: unknown, fallback: Period = "7d"): Period {
  return PERIODS.includes(value as Period) ? (value as Period) : fallback;
}

/**
 * Bucket size for a period's time series: hourly for 24h, daily up to 30 days,
 * weekly for 90 days, so every chart has between 7 and 30 points.
 */
export function bucketFor(period: Period): "hour" | "day" | "week" {
  if (period === "24h") return "hour";
  if (period === "90d") return "week";
  return "day";
}

export type Delta = {
  /** current - previous */
  abs: number;
  /** Relative change, e.g. 0.25 for +25%. Null when the previous value is 0. */
  pct: number | null;
  direction: "up" | "down" | "flat";
};

/** Change of a value against the previous period of the same length. */
export function delta(current: number, previous: number): Delta {
  const c = Number.isFinite(current) ? current : 0;
  const p = Number.isFinite(previous) ? previous : 0;
  const abs = c - p;
  return {
    abs,
    pct: p === 0 ? null : abs / p,
    direction: abs > 0 ? "up" : abs < 0 ? "down" : "flat",
  };
}

/** "+25%", "−3%", "new" (from zero), or "no change". */
export function formatDelta(d: Delta): string {
  if (d.direction === "flat") return "no change";
  if (d.pct === null) return `+${d.abs.toLocaleString("en-IN")} new`;
  const pct = Math.round(d.pct * 100);
  if (pct === 0) return d.abs > 0 ? "+<1%" : "−<1%";
  return `${pct > 0 ? "+" : "−"}${Math.abs(pct)}%`;
}

/** Safe ratio in [0, 1]; 0 when the denominator is 0. */
export function ratio(part: number, whole: number): number {
  if (!whole || whole <= 0 || !Number.isFinite(part)) return 0;
  return Math.max(0, Math.min(1, part / whole));
}

/** Stickiness: DAU / MAU. */
export function stickiness(dau: number, mau: number): number {
  return ratio(dau, mau);
}

export function formatPct(r: number, digits = 0): string {
  return `${(r * 100).toFixed(digits)}%`;
}

export type FunnelStepInput = { key: string; label: string; count: number };
export type FunnelStep = FunnelStepInput & {
  /** Share of the first step. */
  ofTop: number;
  /** Share of the step before (1 for the first step). */
  ofPrev: number;
  /** People lost since the step before. */
  dropped: number;
};

/**
 * Activation funnel. Steps are not forced to be monotonic: a member can verify
 * without picking a college first. Shares are clamped to [0, 1].
 */
export function funnelSteps(steps: FunnelStepInput[]): FunnelStep[] {
  const top = steps[0]?.count ?? 0;
  return steps.map((s, i) => {
    const prev = i === 0 ? s.count : steps[i - 1].count;
    return {
      ...s,
      ofTop: i === 0 ? (top > 0 ? 1 : 0) : ratio(s.count, top),
      ofPrev: i === 0 ? (s.count > 0 ? 1 : 0) : ratio(s.count, prev),
      dropped: Math.max(0, prev - s.count),
    };
  });
}

export type CohortInput = { cohort: string; size: number; retained: number[] };
export type CohortRow = CohortInput & {
  /** retained[k] / size, or null for a week the cohort has not reached yet. */
  rates: (number | null)[];
};

/**
 * Weekly retention matrix. `ageWeeks` is how many full weeks old the cohort is;
 * weeks it has not lived through yet are null (drawn empty, not as 0%).
 */
export function retentionMatrix(
  rows: (CohortInput & { ageWeeks: number })[],
  weeks: number
): CohortRow[] {
  return rows.map(({ ageWeeks, ...r }) => ({
    ...r,
    rates: Array.from({ length: weeks }, (_, k) => {
      if (k + 1 > ageWeeks) return null;
      return ratio(r.retained[k] ?? 0, r.size);
    }),
  }));
}

/** Size-weighted average retention per week column, ignoring cohorts too young for it. */
export function averageRetention(rows: CohortRow[], weeks: number): (number | null)[] {
  return Array.from({ length: weeks }, (_, k) => {
    let kept = 0;
    let size = 0;
    for (const r of rows) {
      if (r.rates[k] === null || r.rates[k] === undefined) continue;
      kept += r.retained[k] ?? 0;
      size += r.size;
    }
    return size > 0 ? kept / size : null;
  });
}

/** Normalise a link_clicks ref_code into a source name: "utm:ig/social/x" -> "ig". */
export function sourceOf(refCode: string | null | undefined): string {
  const raw = (refCode ?? "").trim().toLowerCase();
  if (!raw) return "direct";
  const body = raw.startsWith("utm:") ? raw.slice(4) : raw;
  const first = body.split(/[/?#]/)[0] || "direct";
  const aliases: Record<string, string> = {
    ig: "instagram",
    "instagram.com": "instagram",
    "chatgpt.com": "chatgpt",
    "linkedin.com": "linkedin",
    "producthunt.com": "producthunt",
    "peerlist.io": "peerlist",
    "t.me": "telegram",
    "x.com": "x",
    "twitter.com": "x",
    "bsky.app": "bluesky",
  };
  return aliases[first] ?? first;
}

/** Sum counts per normalised source, largest first; the tail past `top` folds into "other". */
export function groupSources(rows: { ref: string | null; n: number }[], top = 6): { source: string; n: number }[] {
  const map = new Map<string, number>();
  for (const r of rows) {
    const s = sourceOf(r.ref);
    map.set(s, (map.get(s) ?? 0) + (Number(r.n) || 0));
  }
  const sorted = [...map.entries()].map(([source, n]) => ({ source, n })).sort((a, b) => b.n - a.n);
  if (sorted.length <= top) return sorted;
  const head = sorted.slice(0, top);
  const rest = sorted.slice(top).reduce((s, r) => s + r.n, 0);
  return rest > 0 ? [...head, { source: "other", n: rest }] : head;
}

/** Compact number for tiles: 1,284 / 12.9K / 4.2M. */
export function compact(n: number): string {
  if (!Number.isFinite(n)) return "0";
  const a = Math.abs(n);
  if (a < 10_000) return Math.round(n).toLocaleString("en-IN");
  if (a < 1_000_000) return `${(n / 1000).toFixed(a < 100_000 ? 1 : 0)}K`;
  return `${(n / 1_000_000).toFixed(1)}M`;
}
