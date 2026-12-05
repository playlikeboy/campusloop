import { PUBLIC_PROFILE_COLUMNS } from "@/lib/profile-columns";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db";
import { stories, storyHighlights, userProfiles } from "@/db/schema";
import { hexclaveServerApp } from "@/hexclave/server";
import { privateMetadata } from "@/lib/seo";
import { StoryViewerClient } from "./story-viewer-client";

interface PageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const db = getDb();
  const story = await db.query.stories.findFirst({
    where: and(eq(stories.id, id), isNull(stories.deletedAt)),
    with: { user: { columns: PUBLIC_PROFILE_COLUMNS } },
  });
  // Stories are private and last 24 hours: never indexed.
  return privateMetadata(story?.user ? `Story by ${story.user.displayName}` : "Story");
}

export default async function StoryPage({ params }: PageProps) {
  const { id } = await params;
  const user = await hexclaveServerApp.getUser();
  if (!user) redirect("/sign-in");

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });

  if (!profile) redirect("/onboarding");

  // Fetch story details with user and likes
  const rawStory = await db.query.stories.findFirst({
    where: and(eq(stories.id, id), isNull(stories.deletedAt)),
    with: {
      user: {
        columns: PUBLIC_PROFILE_COLUMNS,
        with: {
          institution: true,
        },
      },
      likes: true,
    },
  });

  if (!rawStory?.user) {
    notFound();
  }

  // An expired story stays visible only to its owner (archive) or when it is pinned in a highlight.
  if (rawStory.expiresAt <= new Date() && rawStory.userId !== profile.id) {
    const highlighted = await db
      .select({ id: storyHighlights.id })
      .from(storyHighlights)
      .where(sql`${storyHighlights.storyIds} @> ${JSON.stringify([id])}::jsonb`)
      .limit(1);
    if (highlighted.length === 0) notFound();
  }

  // Fetch all active story IDs for prev/next navigation
  const allStories = await db.query.stories.findMany({
    where: and(gt(stories.expiresAt, new Date()), isNull(stories.deletedAt)),
    orderBy: [desc(stories.createdAt)],
    columns: { id: true },
  });

  const storyIds = allStories.map((s) => s.id);
  const currentIndex = storyIds.indexOf(id);
  const prevStoryId = currentIndex > 0 ? storyIds[currentIndex - 1] : null;
  const nextStoryId =
    currentIndex >= 0 && currentIndex < storyIds.length - 1 ? storyIds[currentIndex + 1] : null;

  const initialLiked = rawStory.likes ? rawStory.likes.some((l) => l.userId === profile.id) : false;
  const initialLikesCount = rawStory.likes ? rawStory.likes.length : 0;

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
      initialLiked={initialLiked}
      initialLikesCount={initialLikesCount}
    />
  );
}
