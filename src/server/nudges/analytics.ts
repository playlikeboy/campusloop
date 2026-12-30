import "server-only";

import { and, eq, gte, ne, sql } from "drizzle-orm";
import type { getDb } from "@/server/db";
import { nudgeSends } from "@/server/db/schema/nudges";
import { posteriorMean, preferredHours } from "@/lib/nudges/engine";
import { TEMPLATE_BY_KEY } from "@/lib/nudges/templates";

type Db = ReturnType<typeof getDb>;
const DAY_MS = 86_400_000;

export interface VariantResult {
  templateKey: string;
  variant: string | null;
  channel: string;
  sends: number;
  clicks: number;
  returns: number;
  unsubs: number;
  /** Sends at least 48h old or with an outcome: the denominator for the return rate. */
  matured: number;
}

/** Sends per template, variant and channel over the last `days` days. */
export async function getNudgeResults(db: Db, now: Date, days = 30): Promise<VariantResult[]> {
  const matured = sql`(${nudgeSends.sentAt} < ${new Date(now.getTime() - 2 * DAY_MS).toISOString()}::timestamptz or ${nudgeSends.cameBackAt} is not null or ${nudgeSends.clickedAt} is not null)`;
  const rows = await db
    .select({
      templateKey: nudgeSends.templateKey,
      variant: nudgeSends.variant,
      channel: nudgeSends.channel,
      sends: sql<number>`count(*)::int`,
      clicks: sql<number>`count(${nudgeSends.clickedAt})::int`,
      returns: sql<number>`count(*) filter (where ${nudgeSends.cameBackAt} is not null or ${nudgeSends.clickedAt} is not null)::int`,
      unsubs: sql<number>`count(${nudgeSends.unsubscribedAt})::int`,
      matured: sql<number>`count(*) filter (where ${matured})::int`,
    })
    .from(nudgeSends)
    .where(
      and(
        eq(nudgeSends.status, "SENT"),
        ne(nudgeSends.source, "test"),
        gte(nudgeSends.sentAt, new Date(now.getTime() - days * DAY_MS))
      )
    )
    .groupBy(nudgeSends.templateKey, nudgeSends.variant, nudgeSends.channel)
    .orderBy(sql`count(*) desc`);
  return rows.map((r) => ({
    ...r,
    sends: Number(r.sends),
    clicks: Number(r.clicks),
    returns: Number(r.returns),
    unsubs: Number(r.unsubs),
    matured: Number(r.matured),
  }));
}

export interface LearnedSummary {
  windowDays: number;
  totalSends: number;
  returnRate: number | null;
  bestVariants: { templateKey: string; name: string; variant: string; rate: number; sends: number; runnerUp: string | null }[];
  bestSendHours: { hour: number; sends: number; rate: number }[];
  /** Hours students are most active (IST), from the activity the autopilot uses for timing. */
  activeHours: number[];
  queued: number;
}

/** "What the autopilot learned" for the last 7 days. */
export async function getLearnedSummary(db: Db, now: Date): Promise<LearnedSummary> {
  const since = new Date(now.getTime() - 7 * DAY_MS);
  const [results, hours, activity, queued] = await Promise.all([
    getNudgeResults(db, now, 7),
    db
      .select({
        hour: nudgeSends.sendHour,
        sends: sql<number>`count(*)::int`,
        returns: sql<number>`count(*) filter (where ${nudgeSends.cameBackAt} is not null or ${nudgeSends.clickedAt} is not null)::int`,
      })
      .from(nudgeSends)
      .where(and(eq(nudgeSends.status, "SENT"), ne(nudgeSends.source, "test"), gte(nudgeSends.sentAt, since)))
      .groupBy(nudgeSends.sendHour),
    db
      .execute(sql`
        select extract(hour from (created_at at time zone 'Asia/Kolkata'))::int as h, count(*)::int as n
        from user_behavior_events where created_at > ${since.toISOString()}::timestamptz group by 1
      `)
      .catch(() => ({ rows: [] })),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(nudgeSends)
      .where(eq(nudgeSends.status, "QUEUED")),
  ]);

  const byTemplate = new Map<string, { variant: string; arm: { sends: number; successes: number } }[]>();
  let totalSends = 0;
  let totalMatured = 0;
  let totalReturns = 0;
  for (const r of results) {
    totalSends += r.sends;
    totalMatured += r.matured;
    totalReturns += r.returns;
    if (!r.variant || !TEMPLATE_BY_KEY[r.templateKey]) continue;
    const list = byTemplate.get(r.templateKey) ?? [];
    const existing = list.find((x) => x.variant === r.variant);
    if (existing) {
      existing.arm.sends += r.matured;
      existing.arm.successes += r.returns;
    } else list.push({ variant: r.variant, arm: { sends: r.matured, successes: r.returns } });
    byTemplate.set(r.templateKey, list);
  }

  const bestVariants = [...byTemplate.entries()]
    .map(([templateKey, list]) => {
      const ranked = [...list].sort((a, b) => posteriorMean(b.arm) - posteriorMean(a.arm));
      const best = ranked[0];
      return {
        templateKey,
        name: TEMPLATE_BY_KEY[templateKey]?.name ?? templateKey,
        variant: best.variant,
        rate: best.arm.sends > 0 ? best.arm.successes / best.arm.sends : 0,
        sends: list.reduce((a, x) => a + x.arm.sends, 0),
        runnerUp: ranked[1]?.variant ?? null,
      };
    })
    .filter((b) => b.sends > 0)
    .sort((a, b) => b.sends - a.sends)
    .slice(0, 12);

  const bestSendHours = hours
    .filter((h) => h.hour !== null && Number(h.sends) >= 5)
    .map((h) => ({ hour: Number(h.hour), sends: Number(h.sends), rate: Number(h.returns) / Number(h.sends) }))
    .sort((a, b) => b.rate - a.rate)
    .slice(0, 5);

  const hist = new Array(24).fill(0);
  for (const r of ((activity as { rows?: Record<string, unknown>[] }).rows ?? []) as Record<string, unknown>[]) {
    const h = Number(r.h);
    if (h >= 0 && h < 24) hist[h] = Number(r.n) || 0;
  }

  return {
    windowDays: 7,
    totalSends,
    returnRate: totalMatured > 0 ? totalReturns / totalMatured : null,
    bestVariants,
    bestSendHours,
    activeHours: preferredHours(hist, 4, 20) ?? [],
    queued: Number(queued[0]?.n ?? 0),
  };
}
