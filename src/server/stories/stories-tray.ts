import { and, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/server/db";
import { follows, stories } from "@/server/db/schema";
import { getRankingVariant } from "@/server/recommendations/experiments";
import { getViewerAffinity } from "@/server/recommendations/viewer-affinity";
import { type RankedStoryGroup, rankAndFilterStories, STORY_AUTHOR_COLUMNS } from "./stories-ranker";

/**
 * The story tray a student sees: their own stories, then the people they
 * follow, ranked by closeness. GET /api/stories returns it, and the story
 * viewer walks it for prev/next, so both always agree on the order.
 */
export async function getStoryTray(profileId: string, now = new Date()): Promise<RankedStoryGroup[]> {
  const db = getDb();

  const [userFollows, affinity] = await Promise.all([
    db.query.follows.findMany({ where: eq(follows.followerId, profileId) }),
    getViewerAffinity(profileId),
  ]);

  const authorIds = [profileId, ...userFollows.map((f) => f.followingId)];
  const activeStories = await db.query.stories.findMany({
    where: and(gt(stories.expiresAt, now), isNull(stories.deletedAt), inArray(stories.userId, authorIds)),
    orderBy: [desc(stories.createdAt)],
    limit: 500,
    with: { user: { columns: STORY_AUTHOR_COLUMNS } },
  });

  return rankAndFilterStories({
    viewerProfileId: profileId,
    activeStories,
    followingIds: userFollows.map((f) => f.followingId),
    friendIds: userFollows.filter((f) => f.isMutual).map((f) => f.followingId),
    engagedAuthorIds: getRankingVariant(profileId) !== "control" ? affinity.engagedAuthorIds : [],
    blockedUserIds: affinity.blockedUserIds,
  });
}

/**
 * Previous and next story ids around `storyId`, in tray order: each person's
 * stories oldest first, people in the order the tray shows them. A story that
 * is not in the tray (opened from a link) gets no neighbours.
 */
export function adjacentStoryIds(
  groups: Pick<RankedStoryGroup, "stories">[],
  storyId: string
): { prevStoryId: string | null; nextStoryId: string | null } {
  const ids = groups.flatMap((g) => g.stories.map((s) => s.id));
  const index = ids.indexOf(storyId);
  if (index < 0) return { prevStoryId: null, nextStoryId: null };
  return {
    prevStoryId: index > 0 ? ids[index - 1] : null,
    nextStoryId: index < ids.length - 1 ? ids[index + 1] : null,
  };
}
