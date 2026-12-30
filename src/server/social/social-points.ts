import { eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { communities } from "@/server/db/schema";
import { awardPoints } from "./gamification-server";

/** Loop Points a student earns for publishing a post. Reversed when the post is deleted. */
export const POST_CREATE_POINTS = 5;
/** Community points for a post published inside it. Reversed when the post is deleted. */
export const COMMUNITY_POST_POINTS = 5;
/** Community points for each new ACTIVE member. Reversed when that member leaves. */
export const COMMUNITY_JOIN_POINTS = 15;

/** Adds `delta` (may be negative) to a community's points, never going below zero. */
export async function adjustCommunityPoints(communityId: string, delta: number): Promise<void> {
  if (!communityId || !Number.isFinite(delta) || delta === 0) return;
  await getDb()
    .update(communities)
    .set({ points: sql`GREATEST(${communities.points} + ${delta}, 0)` })
    .where(eq(communities.id, communityId));
}

/**
 * Who loses the post points when a post is deleted: the stored author, or for an
 * anonymous post the owner doing the delete (staff deleting an anonymous post
 * cannot be mapped back to the author, so nobody is charged).
 */
export function postPointsHolder(
  post: { authorId: string | null; isAnonymous: boolean },
  deleter: { id: string; isStaff: boolean; isOwner: boolean }
): string | null {
  if (post.authorId) return post.authorId;
  if (post.isAnonymous && deleter.isOwner && !deleter.isStaff) return deleter.id;
  return null;
}

/** Takes back the points a post earned its author and its community. Call once, on the first delete. */
export async function reversePostPoints(post: { communityId: string | null }, holderId: string | null): Promise<void> {
  if (holderId) {
    await awardPoints(holderId, -POST_CREATE_POINTS, "DELETE_POST", { bypassCaps: true });
  }
  if (post.communityId) {
    await adjustCommunityPoints(post.communityId, -COMMUNITY_POST_POINTS);
  }
}
