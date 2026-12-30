import "server-only";

import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { follows, posts, userBehaviorEvents } from "@/server/db/schema";
import { type DailyCount, fillDailySeries, postLabel } from "./insights-shape";

export const INSIGHTS_DAYS = 30;
/** Most recent posts considered; keeps the IN list and the query bounded. */
const MAX_POSTS = 300;

export interface ProfileInsights {
  days: number;
  /** Distinct members whose feed showed one of your posts. A number only, never who. */
  reach: number;
  /** Feed impressions of your posts (POST_DWELL events). */
  impressions: number;
  /** Times your posts were opened (POST_VIEW events). */
  postViews: number;
  /** Visits to your profile (PROFILE_VISIT events). */
  profileViews: number;
  topPosts: Array<{ id: string; label: string; reach: number; impressions: number }>;
  followers: { total: number; gained: number; daily: DailyCount[] };
  reachDaily: DailyCount[];
}

/**
 * Pro profile insights for the last 30 days. Aggregates only: every query
 * returns counts, and no viewer id ever leaves this function.
 */
export async function getProfileInsights(profileId: string, now: Date = new Date()): Promise<ProfileInsights> {
  const db = getDb();
  const since = new Date(now.getTime() - INSIGHTS_DAYS * 86_400_000);

  const myPosts = await db
    .select({ id: posts.id, title: posts.title, body: posts.body })
    .from(posts)
    .where(eq(posts.authorId, profileId))
    .orderBy(desc(posts.createdAt))
    .limit(MAX_POSTS);
  const postIds = myPosts.map((p) => p.id);

  const postEvents = postIds.length
    ? and(
        inArray(userBehaviorEvents.targetId, postIds),
        gte(userBehaviorEvents.createdAt, since),
        sql`${userBehaviorEvents.userId} <> ${profileId}`
      )
    : sql`false`;

  const [totals, perPost, reachDaily, profileVisits, followerTotal, followerDaily] = await Promise.all([
    db
      .select({
        reach: sql<number>`count(distinct ${userBehaviorEvents.userId}) filter (where ${userBehaviorEvents.eventType} = 'POST_DWELL')::int`,
        impressions: sql<number>`count(*) filter (where ${userBehaviorEvents.eventType} = 'POST_DWELL')::int`,
        postViews: sql<number>`count(*) filter (where ${userBehaviorEvents.eventType} = 'POST_VIEW')::int`,
      })
      .from(userBehaviorEvents)
      .where(and(postEvents, inArray(userBehaviorEvents.eventType, ["POST_DWELL", "POST_VIEW"]))),
    db
      .select({
        id: userBehaviorEvents.targetId,
        reach: sql<number>`count(distinct ${userBehaviorEvents.userId})::int`,
        impressions: sql<number>`count(*)::int`,
      })
      .from(userBehaviorEvents)
      .where(and(postEvents, eq(userBehaviorEvents.eventType, "POST_DWELL")))
      .groupBy(userBehaviorEvents.targetId)
      .orderBy(sql`count(distinct ${userBehaviorEvents.userId}) desc`)
      .limit(5),
    db
      .select({
        day: sql<string>`to_char(${userBehaviorEvents.createdAt} at time zone 'Asia/Kolkata', 'YYYY-MM-DD')`,
        count: sql<number>`count(distinct ${userBehaviorEvents.userId})::int`,
      })
      .from(userBehaviorEvents)
      .where(and(postEvents, eq(userBehaviorEvents.eventType, "POST_DWELL")))
      .groupBy(sql`1`),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(userBehaviorEvents)
      .where(
        and(
          eq(userBehaviorEvents.targetId, profileId),
          eq(userBehaviorEvents.eventType, "PROFILE_VISIT"),
          gte(userBehaviorEvents.createdAt, since),
          sql`${userBehaviorEvents.userId} <> ${profileId}`
        )
      ),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(follows)
      .where(eq(follows.followingId, profileId)),
    db
      .select({
        day: sql<string>`to_char(${follows.createdAt} at time zone 'Asia/Kolkata', 'YYYY-MM-DD')`,
        count: sql<number>`count(*)::int`,
      })
      .from(follows)
      .where(and(eq(follows.followingId, profileId), gte(follows.createdAt, since)))
      .groupBy(sql`1`),
  ]);

  const byId = new Map(myPosts.map((p) => [p.id, p]));
  const daily = fillDailySeries(followerDaily, INSIGHTS_DAYS, now);

  return {
    days: INSIGHTS_DAYS,
    reach: totals[0]?.reach ?? 0,
    impressions: totals[0]?.impressions ?? 0,
    postViews: totals[0]?.postViews ?? 0,
    profileViews: profileVisits[0]?.n ?? 0,
    topPosts: perPost
      .filter((r): r is typeof r & { id: string } => Boolean(r.id && byId.has(r.id)))
      .map((r) => ({ id: r.id, label: postLabel(byId.get(r.id) ?? {}), reach: r.reach, impressions: r.impressions })),
    followers: { total: followerTotal[0]?.n ?? 0, gained: daily.reduce((s, d) => s + d.count, 0), daily },
    reachDaily: fillDailySeries(reachDaily, INSIGHTS_DAYS, now),
  };
}
