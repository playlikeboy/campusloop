import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import {
  anonIdentityVault,
  comments,
  commentVotes,
  posts,
  reelComments,
  reels,
  userProfiles,
} from "@/server/db/schema";
import { requireProfile } from "@/server/auth/require-profile";
import { deriveAnonHandle, openSealedIdentity, sealIdentity } from "@/server/posts/anonymity";
import { hidesAuthor, hidesCommentActor } from "@/lib/content/confession-privacy";
import { runInBackground } from "@/server/platform/background";
import { refuseMemberLink, refuseSpamComment } from "@/server/moderation/member-spam";
import { runSafetyCheck } from "@/server/moderation/rules";
import { cleanNotificationSnippet, createNotification, notifyMentions } from "@/server/notifications/notifications";
import { recordStreakActivity } from "@/server/streaks/streak-service";
import { getCachedAuthUser } from "@/server/platform/server-cache";
import { bumpPostStat } from "@/server/recommendations/engagement-stats";
import { MAX_COMMENT_CHARS } from "@/config/feed";
import { rewardFirstNewcomerReply } from "@/server/newcomer-help/sweep";
import { viewerCanReadPost } from "@/server/posts/post-visibility";
import { requireCapability } from "@/server/auth/trust-server";
import { isBlockedEitherWay } from "@/server/social/blocks";
import { canSeePostThread, isAllowedUploadUrl, isStaffRole, replyToUserIdIsValid } from "@/server/posts/post-rules";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(req: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    // Number(null) is 0, so a missing ?limit must be handled before the clamp.
    const limitParam = searchParams.get("limit");
    const requestedLimit = limitParam ? Number(limitParam) : Number.NaN;
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(Math.max(Math.floor(requestedLimit), 1), 100)
      : 100;
    const before = searchParams.get("before");
    const db = getDb();

    // Optional user authentication for personalized like hydration
    let currentProfileId: string | null = null;
    let currentRole: string | null = null;
    try {
      const user = await getCachedAuthUser();
      if (user) {
        const profile = await db.query.userProfiles.findFirst({
          where: eq(userProfiles.userId, user.id),
          columns: { id: true, role: true },
        });
        currentProfileId = profile?.id ?? null;
        currentRole = profile?.role ?? null;
      }
    } catch {
      // Unauthenticated viewers are supported
    }

    // A deleted, hidden or held post has no public thread: only its author and
    // staff see the comments. Comments of a private-community post are
    // members-only, like the post itself.
    const parentPost = await db.query.posts.findFirst({
      where: eq(posts.id, id),
      columns: { communityId: true, status: true, authorId: true },
    });
    if (parentPost) {
      const viewer = currentProfileId ? { id: currentProfileId, role: currentRole } : null;
      if (!canSeePostThread(parentPost, viewer)) {
        return NextResponse.json({ error: "Post not found" }, { status: 404 });
      }
      if (!isStaffRole(currentRole) && !(await viewerCanReadPost(db, parentPost, currentProfileId))) {
        return NextResponse.json({ error: "Post not found" }, { status: 404 });
      }
    }

    const commentConditions = [eq(comments.postId, id), eq(comments.status, "PUBLISHED")];
    if (before) {
      const beforeDate = new Date(before);
      if (Number.isFinite(beforeDate.getTime())) {
        commentConditions.push(sql`${comments.createdAt} < ${beforeDate}`);
      }
    }

    const postComments = await db.query.comments.findMany({
      where: and(...commentConditions),
      orderBy: [desc(comments.createdAt)],
      limit,
      with: {
        author: {
          columns: {
            id: true,
            username: true,
            displayName: true,
            avatarUrl: true,
            points: true,
            institutionId: true,
            role: true,
            isCollegeVerified: true,
            plan: true,
            planExpiresAt: true,
          },
        },
        replyToUser: {
          columns: {
            id: true,
            username: true,
            displayName: true,
          },
        },
      },
    });

    // If no post comments found, check if it's a reel ID
    if (postComments.length === 0) {
      const reel = await db.query.reels.findFirst({
        where: eq(reels.id, id),
      });
      if (reel) {
        const reelCommentsList = await db
          .select({
            id: reelComments.id,
            body: reelComments.body,
            createdAt: reelComments.createdAt,
            author: {
              id: userProfiles.id,
              username: userProfiles.username,
              displayName: userProfiles.displayName,
              avatarUrl: userProfiles.avatarUrl,
              points: userProfiles.points,
              role: userProfiles.role,
              isCollegeVerified: userProfiles.isCollegeVerified,
            },
          })
          .from(reelComments)
          .leftJoin(userProfiles, eq(reelComments.authorId, userProfiles.id))
          .where(eq(reelComments.reelId, id))
          .orderBy(asc(reelComments.createdAt));

        return NextResponse.json(
          reelCommentsList.map((c) => ({
            id: c.id,
            postId: id,
            body: c.body,
            isAnonymous: false,
            status: "PUBLISHED",
            likesCount: 0,
            repliesCount: 0,
            isPinned: false,
            hasLiked: false,
            createdAt: c.createdAt.toISOString(),
            author: c.author
              ? {
                  id: c.author.id,
                  username: c.author.username,
                  displayName: c.author.displayName,
                  avatarUrl: c.author.avatarUrl,
                  points: c.author.points,
                  role: c.author.role,
                  isCollegeVerified: c.author.isCollegeVerified,
                }
              : null,
          }))
        );
      }
    }

    const postCommentsAscending = [...postComments].reverse();

    // Batch hydrate viewer votes
    const likedCommentIds = new Set<string>();
    if (currentProfileId && postComments.length > 0) {
      const itemIds = postCommentsAscending.map((c) => c.id);
      const userVotes = await db
        .select({ commentId: commentVotes.commentId })
        .from(commentVotes)
        .where(and(eq(commentVotes.userId, currentProfileId), inArray(commentVotes.commentId, itemIds)));
      for (const v of userVotes) {
        likedCommentIds.add(v.commentId);
      }
    }

    // Strip author identity for anonymous comments before it leaves the server.
    const sanitized = postCommentsAscending.map((comment) => {
      const hasLiked = likedCommentIds.has(comment.id);
      const enriched = {
        ...comment,
        hasLiked,
        likesCount: comment.likesCount || 0,
        repliesCount: comment.repliesCount || 0,
        isPinned: Boolean(comment.isPinned),
      };

      if (!enriched.isAnonymous) return enriched;
      const rest = { ...enriched } as Partial<Record<"author", unknown>>;
      delete rest.author;
      return { ...rest, author: null };
    });

    return NextResponse.json(sanitized);
  } catch (error) {
    console.error("Error fetching comments:", error);
    return NextResponse.json({ error: "Failed to fetch comments" }, { status: 500 });
  }
}

export async function POST(req: Request, { params }: RouteParams) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const { id } = await params;
    const db = getDb();

    const capabilityBlocked = await requireCapability(profile, "comment");
    if (capabilityBlocked) return capabilityBlocked;

    const { body, isAnonymous, parentId, replyToUserId, imageUrl } = (await req.json()) as {
      body: string;
      isAnonymous?: boolean;
      parentId?: string;
      replyToUserId?: string;
      imageUrl?: string;
    };

    if (typeof body !== "string" || body.trim().length === 0) {
      return NextResponse.json({ error: "Comment cannot be empty" }, { status: 400 });
    }
    if (imageUrl !== undefined && imageUrl !== null && imageUrl !== "" && !isAllowedUploadUrl(imageUrl)) {
      return NextResponse.json({ error: "Images must be uploaded through CampusLoop." }, { status: 400 });
    }
    if (body.trim().length > MAX_COMMENT_CHARS) {
      return NextResponse.json(
        { error: `Comment cannot exceed ${MAX_COMMENT_CHARS} characters` },
        { status: 400 }
      );
    }

    const safety = runSafetyCheck({ body });
    if (safety.blocked) {
      return NextResponse.json(
        { error: safety.messages.join(" "), messages: safety.messages, riskScore: safety.riskScore },
        { status: 400 }
      );
    }

    const anonymous = Boolean(isAnonymous);
    const spamRefused = await refuseSpamComment(profile, body, anonymous);
    if (spamRefused) return spamRefused;

    const commentId = randomUUID();
    let anonHandle: string | null = null;

    if (anonymous) {
      if (profile.anonymousUsername) {
        anonHandle = profile.anonymousUsername;
      } else {
        try {
          anonHandle = deriveAnonHandle(profile.id);
        } catch (err) {
          // Fail closed: a fallback handle built from the profile id would leak a prefix of it.
          console.warn("Anonymity hashing failed:", err);
          return NextResponse.json({ error: "Anonymous commenting is unavailable right now." }, { status: 503 });
        }
      }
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
        // Reel comments are in their own table, which the weekly link count doesn't read.
        const linkRefused = refuseMemberLink(profile, body);
        if (linkRefused) return linkRefused;

        const [newReelComment] = await db
          .insert(reelComments)
          .values({
            reelId: id,
            authorId: profile.id,
            body: body.trim(),
          })
          .returning();

        // Always calculate true comments count from reelComments
        const [actualCommentsCount] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(reelComments)
          .where(eq(reelComments.reelId, id));

        await db
          .update(reels)
          .set({
            commentsCount: actualCommentsCount?.count || 0,
          })
          .where(eq(reels.id, id));

        try {
          await db
            .update(userProfiles)
            .set({ points: sql`${userProfiles.points} + 2` })
            .where(eq(userProfiles.id, profile.id));
        } catch {}

        return NextResponse.json({
          id: newReelComment.id,
          postId: id,
          body: newReelComment.body,
          isAnonymous: false,
          status: "PUBLISHED",
          likesCount: 0,
          repliesCount: 0,
          isPinned: false,
          hasLiked: false,
          createdAt: newReelComment.createdAt.toISOString(),
          author: {
            id: profile.id,
            username: profile.username,
            displayName: profile.displayName,
            avatarUrl: profile.avatarUrl,
            points: (profile.points || 0) + 2,
          },
        });
      }

      return NextResponse.json({ error: "Post or Reel not found" }, { status: 404 });
    }

    if (targetPost.status === "DELETED") {
      return NextResponse.json({ error: "Cannot comment on a deleted post" }, { status: 400 });
    }

    if (targetPost.status !== "PUBLISHED") {
      return NextResponse.json({ error: "Post is not available for commenting" }, { status: 400 });
    }

    // Private-community posts take comments from members only, like reading them.
    if (!(await viewerCanReadPost(db, targetPost, profile.id))) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    // No commenting on the post of someone you blocked or who blocked you.
    if (targetPost.authorId && (await isBlockedEitherWay(profile.id, targetPost.authorId))) {
      return NextResponse.json({ error: "You can't comment on this post" }, { status: 403 });
    }

    let parentComment: typeof comments.$inferSelect | null | undefined = null;
    if (parentId) {
      parentComment = await db.query.comments.findFirst({
        where: eq(comments.id, parentId),
      });

      if (!parentComment) {
        return NextResponse.json({ error: "Parent comment not found" }, { status: 404 });
      }

      if (parentComment.postId !== id) {
        return NextResponse.json({ error: "Parent comment does not belong to this post" }, { status: 400 });
      }

      if (parentComment.status === "DELETED") {
        return NextResponse.json({ error: "Cannot reply to a deleted comment" }, { status: 400 });
      }

      if (parentComment.authorId && (await isBlockedEitherWay(profile.id, parentComment.authorId))) {
        return NextResponse.json({ error: "You can't reply to this comment" }, { status: 403 });
      }
    }

    // replyToUserId names whose comment this answers; it must be the parent's
    // (named) author, never an arbitrary student to ping.
    if (!replyToUserIdIsValid(replyToUserId, parentComment)) {
      return NextResponse.json({ error: "Invalid reply target" }, { status: 400 });
    }

    // Direct sequential insert (no nested db.transaction which breaks in Neon HTTP driver)
    const [newComment] = await db
      .insert(comments)
      .values({
        id: commentId,
        postId: id,
        authorId: anonymous ? null : profile.id,
        pseudonym: anonHandle,
        parentId: parentId || null,
        replyToUserId: typeof replyToUserId === "string" && replyToUserId ? replyToUserId : null,
        imageUrl: isAllowedUploadUrl(imageUrl) ? imageUrl : null,
        body: body.trim(),
        isAnonymous: anonymous,
        status: safety.status,
        likesCount: 0,
        repliesCount: 0,
        isPinned: false,
      })
      .returning();
    bumpPostStat(id, "comments");

    // Increment repliesCount on parent comment
    if (parentId) {
      try {
        await db
          .update(comments)
          .set({ repliesCount: sql`${comments.repliesCount} + 1` })
          .where(eq(comments.id, parentId));
      } catch (countErr) {
        console.warn("Could not increment repliesCount on parent comment:", countErr);
      }
    }

    if (anonymous && anonHandle) {
      try {
        await db
          .insert(anonIdentityVault)
          .values({
            handle: anonHandle,
            sealedIdentity: sealIdentity(profile.id),
          })
          .onConflictDoNothing({ target: anonIdentityVault.handle });
      } catch (err) {
        console.warn("Anon vault insert warning:", err);
      }
    }

    // Award +2 Loop Points safely
    try {
      await db
        .update(userProfiles)
        .set({ points: sql`${userProfiles.points} + 2` })
        .where(eq(userProfiles.id, profile.id));
    } catch (err) {
      console.warn("Points update warning:", err);
    }

    // First human reply on a newcomer's first post earns Loop Points (3 a day). Never throws.
    runInBackground(
      rewardFirstNewcomerReply({
        postId: id,
        commentId: newComment.id,
        commenter: profile,
        commentIsAnonymous: anonymous,
        commentStatus: String(newComment.status),
      }),
      "newcomer reply reward"
    );

    // Keep student streak alive for participating in discussions
    runInBackground(
      recordStreakActivity({
        userId: profile.id,
        eventType: "COMMENT_CREATE",
        sourceEntityId: newComment.id,
      }),
      "streak activity"
    );

    // Trigger in-app notifications safely without blocking the comment response.
    // A comment held for review is not visible yet, so nobody is pinged about it.
    if (safety.status === "PUBLISHED") {
      try {
        const snippet = cleanNotificationSnippet(body);

        // The post's real author, unsealed from the vault for anonymous posts.
        let postAuthorId = targetPost?.authorId ?? null;
        if (!postAuthorId && targetPost?.pseudonym && hidesAuthor(targetPost)) {
          const vault = await db.query.anonIdentityVault.findFirst({
            where: eq(anonIdentityVault.handle, targetPost.pseudonym),
          });
          if (vault?.sealedIdentity) {
            try {
              postAuthorId = openSealedIdentity(vault.sealedIdentity);
            } catch {}
          }
        }
        const hideActor = hidesCommentActor({
          post: targetPost,
          commenterId: profile.id,
          postAuthorId,
          commentIsAnonymous: anonymous,
        });

        if (parentId) {
          let parentAuthorId = parentComment?.authorId;
          if (!parentAuthorId && parentComment?.isAnonymous && parentComment?.pseudonym) {
            const vault = await db.query.anonIdentityVault.findFirst({
              where: eq(anonIdentityVault.handle, parentComment.pseudonym),
            });
            if (vault?.sealedIdentity) {
              try {
                parentAuthorId = openSealedIdentity(vault.sealedIdentity);
              } catch {}
            }
          }
          if (parentAuthorId && parentAuthorId !== profile.id) {
            await createNotification({
              userId: parentAuthorId,
              type: "REPLY",
              actorId: profile.id,
              referenceId: id,
              previewText: snippet,
              anonymous: hideActor,
            });
          }
        } else if (postAuthorId && postAuthorId !== profile.id) {
          await createNotification({
            userId: postAuthorId,
            type: "COMMENT",
            actorId: profile.id,
            referenceId: id,
            previewText: snippet,
            anonymous: hideActor,
          });
        }

        // Also trigger @mention notifications from comment body
        runInBackground(
          notifyMentions({
            text: body,
            actorId: profile.id,
            referenceId: id,
            anonymous: hideActor,
          }),
          "comment mention notifications"
        );
      } catch (notifErr) {
        console.warn("Notification insert warning:", notifErr);
      }
    }

    const hydratedResponse = {
      ...newComment,
      hasLiked: false,
      likesCount: 0,
      repliesCount: 0,
      isPinned: false,
      author: anonymous
        ? null
        : {
            id: profile.id,
            username: profile.username,
            displayName: profile.displayName,
            avatarUrl: profile.avatarUrl,
            points: (profile.points || 0) + 2,
            institutionId: profile.institutionId,
          },
    };

    return NextResponse.json(hydratedResponse, { status: 201 });
  } catch (error) {
    console.error("Error creating comment:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to create comment" },
      { status: 500 }
    );
  }
}
