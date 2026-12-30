import { and, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { anonIdentityVault, posts, reelLikes, reels, votes } from "@/server/db/schema";
import { requireProfile } from "@/server/auth/require-profile";
import { openSealedIdentity } from "@/server/posts/anonymity";
import { createNotification } from "@/server/notifications/notifications";
import { bumpPostStat } from "@/server/recommendations/engagement-stats";
import { requireCapability } from "@/server/auth/trust-server";
import { runInBackground } from "@/server/platform/background";
import { isBlockedEitherWay } from "@/server/social/blocks";
import { viewerCanReadPost } from "@/server/posts/post-visibility";

interface RouteParams {
  params: Promise<{ id: string }>;
}

async function sendLikeNotification(postId: string, actorProfileId: string) {
  try {
    const db = getDb();
    const targetPost = await db.query.posts.findFirst({
      where: eq(posts.id, postId),
    });

    if (!targetPost) return;

    let targetAuthorId = targetPost.authorId;

    // If anonymous, resolve the recipient's real profile ID from identity vault
    if (!targetAuthorId && targetPost.isAnonymous && targetPost.pseudonym) {
      try {
        const vault = await db.query.anonIdentityVault.findFirst({
          where: eq(anonIdentityVault.handle, targetPost.pseudonym),
        });
        if (vault?.sealedIdentity) {
          targetAuthorId = openSealedIdentity(vault.sealedIdentity);
        }
      } catch (err) {
        console.warn("Could not unseal anonymous author for like notification:", err);
      }
    }

    if (targetAuthorId && targetAuthorId !== actorProfileId) {
      await createNotification({
        userId: targetAuthorId,
        type: "LIKE",
        actorId: actorProfileId,
        referenceId: postId,
        previewText: targetPost.body || targetPost.title || "Liked your post",
      });
    }
  } catch (error) {
    console.warn("Failed to dispatch like notification:", error);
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

    const { value } = (await req.json()) as { value: number };

    if (value !== 1 && value !== -1 && value !== 0) {
      return NextResponse.json({ error: "Invalid vote value" }, { status: 400 });
    }

    // Check if target is a Post or a Reel
    const targetPost = await db.query.posts.findFirst({
      where: eq(posts.id, id),
    });

    if (!targetPost) {
      const targetReel = await db.query.reels.findFirst({
        where: eq(reels.id, id),
      });

      if (targetReel) {
        const existingReelLike = await db.query.reelLikes.findFirst({
          where: and(eq(reelLikes.reelId, id), eq(reelLikes.userId, profile.id)),
        });

        let isLiked = false;
        if (existingReelLike) {
          if (value === 0 || value === -1) {
            await db.delete(reelLikes).where(eq(reelLikes.id, existingReelLike.id));
            isLiked = false;
          } else {
            isLiked = true;
          }
        } else {
          if (value === 1) {
            await db.insert(reelLikes).values({
              reelId: id,
              userId: profile.id,
            });
            isLiked = true;
          }
        }

        // Recalculate true likes count from source of truth
        const [actualCount] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(reelLikes)
          .where(eq(reelLikes.reelId, id));

        const likesCount = actualCount?.count || 0;

        await db.update(reels).set({ likesCount }).where(eq(reels.id, id));

        return NextResponse.json({
          message: isLiked ? "Vote cast" : "Vote removed",
          userVote: isLiked ? 1 : 0,
          votesCount: likesCount,
        });
      }

      return NextResponse.json({ error: "Post or Reel not found" }, { status: 404 });
    }

    // Only live posts the viewer can read take votes, and never across a block.
    if (targetPost.status !== "PUBLISHED" || !(await viewerCanReadPost(db, targetPost, profile.id))) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }
    if (targetPost.authorId && (await isBlockedEitherWay(profile.id, targetPost.authorId))) {
      return NextResponse.json({ error: "You can't vote on this post" }, { status: 403 });
    }

    // Check if vote already exists for this post
    const existingVote = await db.query.votes.findFirst({
      where: and(eq(votes.postId, id), eq(votes.userId, profile.id)),
    });

    if (existingVote) {
      if (value === 0) {
        // Explicitly remove vote
        await db.delete(votes).where(eq(votes.id, existingVote.id));
        return NextResponse.json({ message: "Vote removed", userVote: 0 });
      } else if (existingVote.value !== value) {
        // Update vote value
        await db.update(votes).set({ value }).where(eq(votes.id, existingVote.id));

        // Trigger notification if updated to an upvote
        if (value === 1) {
          runInBackground(sendLikeNotification(id, profile.id), "like notification");
          bumpPostStat(id, "votes");
        }

        return NextResponse.json({ message: "Vote updated", userVote: value });
      } else {
        // Vote already set to desired value
        return NextResponse.json({ message: "Vote confirmed", userVote: value });
      }
    } else {
      if (value !== 0) {
        // Insert new vote
        await db.insert(votes).values({
          postId: id,
          userId: profile.id,
          value,
        });

        // Trigger notification if it's an upvote
        if (value === 1) {
          runInBackground(sendLikeNotification(id, profile.id), "like notification");
          bumpPostStat(id, "votes");
        }

        return NextResponse.json({ message: "Vote cast", userVote: value });
      }
    }

    return NextResponse.json({ userVote: 0 });
  } catch (error) {
    console.error("Error casting vote:", error);
    return NextResponse.json({ error: "Failed to cast vote" }, { status: 500 });
  }
}
