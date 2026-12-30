import { inArray, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { storyLikes } from "@/server/db/schema";
import { isBlockedEitherWay } from "@/server/social/blocks";

/**
 * Whether a signed-in member may open this person's stories by id. The story
 * tray already leaves these out; the story page, the like route and highlights
 * start from an id instead, so they ask here. Refused when either person has
 * blocked the other, or when the author's account is suspended or banned.
 */
export async function canViewStoriesOf(
  viewerId: string,
  author: { id: string; status: string }
): Promise<boolean> {
  if (author.id === viewerId) return true;
  if (author.status !== "ACTIVE") return false;
  return !(await isBlockedEitherWay(viewerId, author.id));
}

export interface StoryLikeSummary {
  likesCount: number;
  hasLiked: boolean;
}

/**
 * Like count and "did I like it" per story id. Who liked a story is for its
 * author only (GET /api/stories/[id]/like), so the rows never leave the server.
 */
export async function getStoryLikeSummaries(
  storyIds: string[],
  viewerId: string
): Promise<Map<string, StoryLikeSummary>> {
  if (storyIds.length === 0) return new Map();
  const rows = await getDb()
    .select({
      storyId: storyLikes.storyId,
      likesCount: sql<number>`count(*)::int`,
      hasLiked: sql<boolean>`bool_or(${storyLikes.userId} = ${viewerId})`,
    })
    .from(storyLikes)
    .where(inArray(storyLikes.storyId, storyIds))
    .groupBy(storyLikes.storyId);
  return new Map(
    rows.map((row) => [row.storyId, { likesCount: Number(row.likesCount) || 0, hasLiked: Boolean(row.hasLiked) }])
  );
}
