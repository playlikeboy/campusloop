import { PUBLIC_PROFILE_COLUMNS } from "@/server/social/profile-columns";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { canViewStoriesOf, getStoryLikeSummaries } from "@/server/stories/access";
import { getDb } from "@/server/db";
import { stories, storyHighlights, userProfiles } from "@/server/db/schema";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { privateMetadata } from "@/lib/seo";
import { adjacentStoryIds, getStoryTray } from "@/server/stories/stories-tray";
import { StoryViewerClient } from "@/features/stories/components/story-viewer-client";

interface PageProps {
  params: Promise<{ id: string }>;
}

/**
 * The signed-in member and the story, or a null story when they may not open
 * it. Shared by the title and the page, so the title never names an author the
 * page then refuses to show.
 */
const loadStoryForViewer = cache(async (id: string) => {
  const user = await hexclaveServerApp.getUser();
  if (!user) return { user: null, profile: null, story: null };

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });
  if (!profile) return { user, profile: null, story: null };

  const story = await db.query.stories.findFirst({
    where: and(eq(stories.id, id), isNull(stories.deletedAt)),
    with: {
      user: {
        columns: PUBLIC_PROFILE_COLUMNS,
        with: {
          institution: true,
        },
      },
    },
  });
  const isAllowed = story?.user ? await canViewStoriesOf(profile.id, story.user) : false;
  return { user, profile, story: isAllowed ? story : null };
});

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { story } = await loadStoryForViewer((await params).id);
  // Stories are private and last 24 hours: never indexed.
  return privateMetadata(story?.user ? `Story by ${story.user.displayName}` : "Story");
}

export default async function StoryPage({ params }: PageProps) {
  const { id } = await params;
  const { user, profile, story: rawStory } = await loadStoryForViewer(id);
  if (!user) redirect("/sign-in");
  if (!profile) redirect("/onboarding");
  if (!rawStory?.user) notFound();

  const db = getDb();

  // An expired story stays visible only to its owner (archive) or when it is pinned in a highlight.
  if (rawStory.expiresAt <= new Date() && rawStory.userId !== profile.id) {
    const highlighted = await db
      .select({ id: storyHighlights.id })
      .from(storyHighlights)
      .where(sql`${storyHighlights.storyIds} @> ${JSON.stringify([id])}::jsonb`)
      .limit(1);
    if (highlighted.length === 0) notFound();
  }

  // Prev/next follow the story tray the viewer saw: their own stories, then
  // the people they follow ranked by closeness (same query as GET /api/stories).
  const tray = await getStoryTray(profile.id).catch(() => []);
  const { prevStoryId, nextStoryId } = adjacentStoryIds(tray, id);

  const likes = (await getStoryLikeSummaries([id], profile.id)).get(id);

  const formattedStory = {
    id: rawStory.id,
    mediaUrl: rawStory.mediaUrl,
    text: rawStory.text,
    backgroundColor: rawStory.backgroundColor,
    createdAt: rawStory.createdAt ? new Date(rawStory.createdAt).toISOString() : new Date().toISOString(),
    expiresAt: rawStory.expiresAt ? new Date(rawStory.expiresAt).toISOString() : new Date().toISOString(),
    author: {
      id: rawStory.user.id,
      displayName: rawStory.user.displayName,
      username: rawStory.user.username,
      avatarUrl: rawStory.user.avatarUrl,
      institution: rawStory.user.institution ? { name: rawStory.user.institution.name } : null,
    },
  };

  return (
    <StoryViewerClient
      story={formattedStory}
      currentUserId={profile.id}
      prevStoryId={prevStoryId}
      nextStoryId={nextStoryId}
      initialLiked={likes?.hasLiked ?? false}
      initialLikesCount={likes?.likesCount ?? 0}
    />
  );
}
