/**
 * Credits Telegram Loop Points: writes the ledger row (telegram_point_events),
 * then credits the profile through the shared awardPoints. Our own caps
 * (src/server/telegram/rewards.ts) apply, so awardPoints runs with bypassCaps.
 */

import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { telegramPointEvents, userProfiles } from "@/server/db/schema";
import { awardPoints } from "@/server/social/gamification-server";
import {
  cappedPoints,
  type DailyUsage,
  ONE_TIME_REASONS,
  TG_GROUP_JOIN_REVERSED,
  TG_REWARDS,
  type TgRewardReason,
  utcDayStart,
} from "./rewards";

const RECURRING = Object.keys(TG_REWARDS).filter((r) => !ONE_TIME_REASONS.has(r));

export async function dailyUsage(profileId: string, now = new Date()): Promise<DailyUsage> {
  const rows = await getDb()
    .select({ reason: telegramPointEvents.reason, points: sql<number>`sum(${telegramPointEvents.points})::int`, n: sql<number>`count(*)::int` })
    .from(telegramPointEvents)
    .where(
      and(
        eq(telegramPointEvents.profileId, profileId),
        gte(telegramPointEvents.createdAt, utcDayStart(now)),
        inArray(telegramPointEvents.reason, RECURRING)
      )
    )
    .groupBy(telegramPointEvents.reason);
  const usage: DailyUsage = { totalPoints: 0, counts: {} };
  for (const row of rows) {
    usage.totalPoints += Number(row.points);
    usage.counts[row.reason] = Number(row.n);
  }
  return usage;
}

/**
 * Awards `reason` once per `ref`. Returns the points credited (0 when capped,
 * already given, or on error). Never throws.
 */
export async function awardTelegramPoints(profileId: string, reason: TgRewardReason, ref: string): Promise<number> {
  try {
    const points = cappedPoints(reason, await dailyUsage(profileId));
    if (points <= 0) return 0;
    const inserted = await getDb()
      .insert(telegramPointEvents)
      .values({ profileId, reason, points, ref })
      .onConflictDoNothing()
      .returning({ id: telegramPointEvents.id });
    if (inserted.length === 0) return 0;
    await awardPoints(profileId, points, `TELEGRAM_${reason.toUpperCase()}`, { referenceId: ref, bypassCaps: true });
    return points;
  } catch (error) {
    console.warn("[telegram] award failed:", error instanceof Error ? error.message : "unknown");
    return 0;
  }
}

/** Takes back the group-join reward (left within 7 days). Once per profile. */
export async function reverseGroupJoin(profileId: string): Promise<boolean> {
  try {
    const inserted = await getDb()
      .insert(telegramPointEvents)
      .values({ profileId, reason: TG_GROUP_JOIN_REVERSED, points: -TG_REWARDS.tg_group_join, ref: profileId })
      .onConflictDoNothing()
      .returning({ id: telegramPointEvents.id });
    if (inserted.length === 0) return false;
    await awardPoints(profileId, -TG_REWARDS.tg_group_join, "TELEGRAM_TG_GROUP_JOIN_REVERSED", { bypassCaps: true });
    return true;
  } catch {
    return false;
  }
}

export async function groupJoinRewardedAt(profileId: string): Promise<{ at: Date; reversed: boolean } | null> {
  const rows = await getDb()
    .select({ reason: telegramPointEvents.reason, at: telegramPointEvents.createdAt })
    .from(telegramPointEvents)
    .where(
      and(
        eq(telegramPointEvents.profileId, profileId),
        inArray(telegramPointEvents.reason, ["tg_group_join", TG_GROUP_JOIN_REVERSED])
      )
    );
  const given = rows.find((r) => r.reason === "tg_group_join");
  if (!given) return null;
  return { at: given.at, reversed: rows.some((r) => r.reason === TG_GROUP_JOIN_REVERSED) };
}

export async function telegramPointsSince(profileId: string, since: Date): Promise<number> {
  const [row] = await getDb()
    .select({ total: sql<number>`coalesce(sum(${telegramPointEvents.points}), 0)::int` })
    .from(telegramPointEvents)
    .where(and(eq(telegramPointEvents.profileId, profileId), gte(telegramPointEvents.createdAt, since)));
  return Number(row?.total ?? 0);
}

/** All Telegram points awarded since `since` (admin digest). */
export async function telegramPointsAwardedSince(since: Date): Promise<number> {
  const [row] = await getDb()
    .select({ total: sql<number>`coalesce(sum(${telegramPointEvents.points}), 0)::int` })
    .from(telegramPointEvents)
    .where(gte(telegramPointEvents.createdAt, since));
  return Number(row?.total ?? 0);
}

export interface LeaderRow {
  username: string;
  displayName: string;
  points: number;
}

/** Top members by Telegram-earned points since `since` (default: last 7 days). */
export async function telegramLeaderboard(since = new Date(Date.now() - 7 * 86400000), limit = 10): Promise<LeaderRow[]> {
  const total = sql<number>`sum(${telegramPointEvents.points})::int`;
  const rows = await getDb()
    .select({ username: userProfiles.username, displayName: userProfiles.displayName, points: total })
    .from(telegramPointEvents)
    .innerJoin(userProfiles, eq(userProfiles.id, telegramPointEvents.profileId))
    .where(and(gte(telegramPointEvents.createdAt, since), eq(userProfiles.isSeeded, false)))
    .groupBy(userProfiles.username, userProfiles.displayName)
    .having(sql`sum(${telegramPointEvents.points}) > 0`)
    .orderBy(desc(total))
    .limit(limit);
  return rows.map((r) => ({ ...r, points: Number(r.points) }));
}
