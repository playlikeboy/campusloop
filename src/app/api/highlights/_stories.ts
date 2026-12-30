import { and, inArray, isNull } from "drizzle-orm";
import { getStoryLikeSummaries } from "@/app/api/stories/_access";
import { getDb } from "@/server/db";
import { stories } from "@/server/db/schema";
import { PUBLIC_PROFILE_COLUMNS } from "@/server/social/profile-columns";

/** The stories behind a set of highlights, by id, with a like count instead of who liked them. */
export async function loadHighlightStories(storyIds: string[], viewerId: string) {
  const uniqueIds = [...new Set(storyIds)];
  if (uniqueIds.length === 0) return new Map<string, never>();
  const [rows, likes] = await Promise.all([
    getDb().query.stories.findMany({
      where: and(inArray(stories.id, uniqueIds), isNull(stories.deletedAt)),
      with: { user: { columns: PUBLIC_PROFILE_COLUMNS } },
    }),
    getStoryLikeSummaries(uniqueIds, viewerId),
  ]);
  return new Map(
    rows.map((story) => [story.id, { ...story, ...(likes.get(story.id) ?? { likesCount: 0, hasLiked: false }) }])
  );
}
