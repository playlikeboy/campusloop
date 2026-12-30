import { and, desc, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { stories, storyLikes, userProfiles } from "@/server/db/schema";
import { requireProfile } from "@/server/auth/require-profile";
import { runInBackground } from "@/server/platform/background";
import { createNotification } from "@/server/notifications/notifications";
import { requireCapability } from "@/server/auth/trust-server";
import { canViewStoriesOf } from "@/app/api/stories/_access";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

const MAX_LIKERS = 100;

/** Who liked a story, newest first. Only the person who posted it can ask. */
export async function GET(_req: Request, { params }: RouteParams) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const { id } = await params;
    const db = getDb();

    const story = await db.query.stories.findFirst({
      where: eq(stories.id, id),
      columns: { userId: true, deletedAt: true },
    });
    if (!story || story.deletedAt) {
      return NextResponse.json({ error: "Story not found" }, { status: 404 });
    }
    if (story.userId !== profile.id) {
      return NextResponse.json({ error: "Only the person who posted a story can see who liked it" }, { status: 403 });
    }

    const likers = await db
      .select({
        id: userProfiles.id,
        displayName: userProfiles.displayName,
        username: userProfiles.username,
        avatarUrl: userProfiles.avatarUrl,
      })
      .from(storyLikes)
      .innerJoin(userProfiles, eq(userProfiles.id, storyLikes.userId))
      .where(eq(storyLikes.storyId, id))
      .orderBy(desc(storyLikes.createdAt))
      .limit(MAX_LIKERS);

    return NextResponse.json({ likers });
  } catch (error) {
    console.error("GET /api/stories/[id]/like error:", error);
    return NextResponse.json({ error: "Failed to load likes" }, { status: 500 });
  }
}

export async function POST(req: Request, { params }: RouteParams) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const { id } = await params;
    const db = getDb();

    const capabilityBlocked = await requireCapability(profile, "vote");
    if (capabilityBlocked) return capabilityBlocked;

    const targetStory = await db.query.stories.findFirst({
      where: eq(stories.id, id),
      with: { user: { columns: { id: true, status: true } } },
    });

    if (!targetStory?.user || targetStory.deletedAt) {
      return NextResponse.json({ error: "Story not found" }, { status: 404 });
    }

    const existingLike = await db.query.storyLikes.findFirst({
      where: and(eq(storyLikes.storyId, id), eq(storyLikes.userId, profile.id)),
    });

    let liked = false;
    if (existingLike) {
      await db.delete(storyLikes).where(eq(storyLikes.id, existingLike.id));
      liked = false;
    } else {
      // Taking your own like back stays possible after a block.
      if (!(await canViewStoriesOf(profile.id, targetStory.user))) {
        return NextResponse.json({ error: "Story not found" }, { status: 404 });
      }
      await db.insert(storyLikes).values({
        storyId: id,
        userId: profile.id,
      });
      liked = true;

      // Sent on the like, never the unlike. A like after an unlike would
      // notify again, so createNotification drops a repeat STORY_LIKE from the
      // same person for the same story within 24 hours.
      runInBackground(
        createNotification({
          userId: targetStory.userId,
          actorId: profile.id,
          type: "STORY_LIKE",
          referenceId: targetStory.id,
          previewText: `${profile.displayName} liked your campus vibe`,
        }),
        "story like notification"
      );
    }

    const [likeAgg] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(storyLikes)
      .where(eq(storyLikes.storyId, id));

    return NextResponse.json({ success: true, liked, likesCount: Number(likeAgg?.count) || 0 });
  } catch (error) {
    console.error("Error liking story:", error);
    return NextResponse.json({ error: "Failed to like story" }, { status: 500 });
  }
}
