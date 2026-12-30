import "server-only";

import { and, eq, gt } from "drizzle-orm";
import { getDb } from "@/server/db";
import { feedBoosts, posts } from "@/server/db/schema";
import { invalidateBoostCache, PLAN_BOOST_REASON } from "@/server/feed/feed-boosts";
import { BOOST_HOURS, BOOST_MULTIPLIER, hasPerk, type PlanHolder } from "@/lib/plans/catalog";
import { istWeekKey } from "./period";
import { claimPerkUse, releasePerkUse } from "./server";

export type BoostResult =
  | { ok: true; expiresAt: Date }
  | { ok: false; status: number; error: string; code?: "PRO_ONLY" | "USED_THIS_WEEK" };

/**
 * Pro: one post boost per ISO week (IST). The post gets a NUDGE feed boost
 * (score x BOOST_MULTIPLIER) on its campus feed for 24 hours and the card
 * shows "Boosted". Anonymous posts and confessions can't be boosted, so a
 * boost never hints at who wrote them.
 */
export async function boostPost(
  profile: { id: string } & PlanHolder,
  postId: string,
  now: Date = new Date()
): Promise<BoostResult> {
  if (!hasPerk(profile, "post_boost", now)) {
    return { ok: false, status: 403, code: "PRO_ONLY", error: "Post boosts come with Pro." };
  }
  const db = getDb();
  const post = await db.query.posts.findFirst({
    where: eq(posts.id, postId),
    columns: { id: true, authorId: true, status: true, isAnonymous: true, type: true, institutionId: true },
  });
  if (!post || post.authorId !== profile.id) return { ok: false, status: 404, error: "Post not found." };
  if (post.status !== "PUBLISHED") return { ok: false, status: 400, error: "Only live posts can be boosted." };
  if (post.isAnonymous || post.type === "CONFESSION" || post.type === "ANONYMOUS") {
    return { ok: false, status: 400, error: "Anonymous posts and confessions can't be boosted." };
  }

  const live = await db.query.feedBoosts.findFirst({
    where: and(eq(feedBoosts.targetType, "POST"), eq(feedBoosts.targetId, post.id), eq(feedBoosts.isActive, true), gt(feedBoosts.expiresAt, now)),
    columns: { id: true },
  });
  if (live) return { ok: false, status: 409, error: "This post is already boosted." };

  const week = istWeekKey(now);
  if (!(await claimPerkUse(profile.id, "post_boost", week))) {
    return { ok: false, status: 429, code: "USED_THIS_WEEK", error: "You've used this week's boost. A fresh one lands Monday." };
  }

  const expiresAt = new Date(now.getTime() + BOOST_HOURS * 3_600_000);
  try {
    await db.insert(feedBoosts).values({
      targetType: "POST",
      targetId: post.id,
      multiplier: BOOST_MULTIPLIER,
      mode: "NUDGE",
      priority: 0,
      scope: post.institutionId ? "INSTITUTION" : "GLOBAL",
      institutionId: post.institutionId,
      startsAt: now,
      expiresAt,
      isActive: true,
      reason: PLAN_BOOST_REASON,
      createdByProfileId: profile.id,
    });
  } catch (error) {
    await releasePerkUse(profile.id, "post_boost", week).catch(() => {});
    throw error;
  }
  await invalidateBoostCache();
  return { ok: true, expiresAt };
}
