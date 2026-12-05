import { and, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { stories, storyLikes } from "@/db/schema";
import { requireProfile } from "@/lib/require-profile";
import { runInBackground } from "@/lib/background";
import { createNotification } from "@/lib/notifications";
import { requireCapability } from "@/lib/trust-server";
import { isBlockedEitherWay } from "@/lib/blocks";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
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
    });

    if (!targetStory || targetStory.deletedAt) {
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
      if (await isBlockedEitherWay(profile.id, targetStory.userId)) {
        return NextResponse.json({ error: "You can't like this story" }, { status: 403 });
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
