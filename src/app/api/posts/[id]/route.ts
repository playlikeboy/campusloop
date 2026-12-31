import { deleteNotificationsForPost } from "@/server/notifications/notifications";
import { viewerCanReadPost } from "@/server/posts/post-visibility";
import { PUBLIC_PROFILE_COLUMNS } from "@/server/social/profile-columns";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { MAX_POST_CHARS } from "@/config/feed";
import { getDb } from "@/server/db";
import { anonIdentityVault, comments, pollOptions, pollVotes, posts, userProfiles, votes } from "@/server/db/schema";
import { requireProfile } from "@/server/auth/require-profile";
import { deriveAnonHandle, openSealedIdentity } from "@/server/posts/anonymity";
import { hidesAuthor, isConfession } from "@/lib/content/confession-privacy";
import { decideEditedPost } from "@/server/moderation/post-status";
import { runSafetyCheck } from "@/server/moderation/rules";
import { indexPostVector } from "@/server/qdrant/indexer";
import { getCachedAuthUser } from "@/server/platform/server-cache";
import { editedPostStatus, isPostScope, isStaffRole, postEditRefusal } from "@/server/posts/post-rules";
import { postPointsHolder, reversePostPoints } from "@/server/social/social-points";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

async function verifyPostOwnership(
  targetPost: typeof posts.$inferSelect,
  profile: typeof userProfiles.$inferSelect
): Promise<boolean> {
  if (profile.role === "ADMIN" || profile.role === "MODERATOR") {
    return true;
  }

  if (targetPost.authorId && targetPost.authorId === profile.id) {
    return true;
  }

  if (targetPost.isAnonymous && targetPost.pseudonym) {
    const userAnonHandle = profile.anonymousUsername || deriveAnonHandle(profile.id);
    if (targetPost.pseudonym !== userAnonHandle) {
      return false;
    }

    try {
      const db = getDb();
      const vaultEntry = await db.query.anonIdentityVault.findFirst({
        where: eq(anonIdentityVault.handle, targetPost.pseudonym),
      });

      if (vaultEntry?.sealedIdentity) {
        const unsealedId = openSealedIdentity(vaultEntry.sealedIdentity);
        return unsealedId === profile.id;
      }
    } catch {
      // Fall through to deterministic handle equality
    }

    return targetPost.pseudonym === userAnonHandle;
  }

  return false;
}

export async function GET(req: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    const db = getDb();

    // Optional user authentication for personalized vote hydration and moderator role check
    let viewerProfile: (typeof userProfiles.$inferSelect) | null = null;
    try {
      const user = await getCachedAuthUser();
      if (user) {
        viewerProfile = (await db.query.userProfiles.findFirst({
          where: eq(userProfiles.userId, user.id),
        })) ?? null;
      }
    } catch {
      // Unauthenticated viewers are supported
    }

    const post = await db.query.posts.findFirst({
      where: eq(posts.id, id),
      with: {
        author: { columns: PUBLIC_PROFILE_COLUMNS },
        institution: true,
        community: true,
      },
    });

    if (!post) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    // Enforce post visibility:
    // - DELETED returns 404
    // - PENDING_REVIEW or other non-published statuses are only visible to MODERATOR/ADMIN or the author
    if (post.status === "DELETED") {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    if (post.status !== "PUBLISHED") {
      const isAuthor = viewerProfile && post.authorId === viewerProfile.id;
      const isStaff = viewerProfile && (viewerProfile.role === "MODERATOR" || viewerProfile.role === "ADMIN");
      if (!isAuthor && !isStaff) {
        return NextResponse.json({ error: "Post not found" }, { status: 404 });
      }
    }

    const isStaffViewer = viewerProfile?.role === "MODERATOR" || viewerProfile?.role === "ADMIN";
    if (!isStaffViewer && !(await viewerCanReadPost(db, post, viewerProfile?.id))) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    // Vote and comment totals come from SQL aggregates, never from loaded rows
    // (the comment list below is capped at 200, so its length undercounts).
    const [[voteAgg], [commentAgg], viewerVoteRow] = await Promise.all([
      db
        .select({
          up: sql<number>`count(*) filter (where ${votes.value} > 0)::int`,
          down: sql<number>`count(*) filter (where ${votes.value} < 0)::int`,
        })
        .from(votes)
        .where(eq(votes.postId, id)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(comments)
        .where(and(eq(comments.postId, id), eq(comments.status, "PUBLISHED"))),
      viewerProfile
        ? db.query.votes.findFirst({
            where: and(eq(votes.postId, id), eq(votes.userId, viewerProfile.id)),
            columns: { value: true },
          })
        : Promise.resolve(undefined),
    ]);

    const upvotesCount = Number(voteAgg?.up) || 0;
    const downvotesCount = Number(voteAgg?.down) || 0;
    const userVote = viewerVoteRow?.value ?? 0;
    const votesCount = upvotesCount - downvotesCount;

    // Fetch published comments (safe projection only)
    const postComments = await db.query.comments.findMany({
      where: and(eq(comments.postId, id), eq(comments.status, "PUBLISHED")),
      orderBy: [asc(comments.createdAt)],
      // Post detail carries the first 200 threads; /api/posts/[id]/comments pages the rest
      limit: 200,
      with: {
        author: {
          columns: {
            id: true,
            username: true,
            displayName: true,
            avatarUrl: true,
            branch: true,
            year: true,
          },
        },
      },
    });

    const commentsCount = Number(commentAgg?.count) || 0;

    const safeComments = postComments.map((c) => ({
      id: c.id,
      postId: c.postId,
      body: c.body,
      createdAt: c.createdAt,
      isAnonymous: c.isAnonymous,
      pseudonym: c.isAnonymous ? c.pseudonym : null,
      likesCount: c.likesCount || 0,
      repliesCount: c.repliesCount || 0,
      parentId: c.parentId,
      imageUrl: c.imageUrl,
      isPinned: Boolean(c.isPinned),
      authorId: c.isAnonymous ? null : c.authorId,
      author: c.isAnonymous
        ? null
        : c.author
        ? {
            id: c.author.id,
            username: c.author.username,
            displayName: c.author.displayName,
            avatarUrl: c.author.avatarUrl,
            branch: c.author.branch,
            year: c.author.year,
          }
        : null,
    }));

    // Poll options aggregates (NEVER return raw pollVotes rows)
    let pollOptionsData: Array<{
      id: string;
      text: string;
      voteCount: number;
      selectedByViewer: boolean;
    }> = [];

    if (post.type === "POLL") {
      const [options, viewerPollVotes] = await Promise.all([
        db
          .select({
            id: pollOptions.id,
            text: pollOptions.text,
            voteCount: sql<number>`(select count(*)::int from ${pollVotes} where ${pollVotes.optionId} = ${pollOptions.id})`,
          })
          .from(pollOptions)
          .where(eq(pollOptions.postId, id))
          .orderBy(asc(pollOptions.createdAt)),
        viewerProfile
          ? db
              .select({ optionId: pollVotes.optionId })
              .from(pollVotes)
              .where(and(eq(pollVotes.postId, id), eq(pollVotes.userId, viewerProfile.id)))
          : Promise.resolve([] as { optionId: string }[]),
      ]);
      const picked = new Set(viewerPollVotes.map((v) => v.optionId));

      pollOptionsData = options.map((opt) => ({
        id: opt.id,
        text: opt.text,
        voteCount: Number(opt.voteCount) || 0,
        selectedByViewer: picked.has(opt.id),
      }));
    }

    // Confessions never name their author, even a named repost or an older row.
    const authorHidden = hidesAuthor(post);

    // Safe author projection: strip authentication fields & anonymous profile IDs
    const safeAuthor = authorHidden
      ? null
      : post.author
      ? {
          id: post.author.id,
          username: post.author.username,
          displayName: post.author.displayName,
          avatarUrl: post.author.avatarUrl,
          branch: post.author.branch,
          year: post.author.year,
          institutionId: post.author.institutionId,
        }
      : null;

    const safePost = {
      id: post.id,
      type: post.type,
      scope: post.scope,
      title: post.title,
      body: post.body,
      isAnonymous: authorHidden,
      pseudonym: isConfession(post) ? null : post.pseudonym,
      isEdited: post.isEdited,
      repostOfId: post.repostOfId,
      repostComment: post.repostComment,
      status: post.status,
      createdAt: post.createdAt,
      updatedAt: post.updatedAt,
      institutionId: post.institutionId,
      institution: post.institution
        ? {
            id: post.institution.id,
            name: post.institution.name,
            slug: post.institution.slug,
            state: post.institution.state,
          }
        : null,
      communityId: post.communityId,
      community: post.community
        ? {
            id: post.community.id,
            name: post.community.name,
            slug: post.community.slug,
            avatarUrl: post.community.avatarUrl,
          }
        : null,
      authorId: authorHidden ? null : post.authorId,
      author: safeAuthor,
      votesCount,
      upvotesCount,
      downvotesCount,
      voteScore: votesCount,
      userVote,
      commentsCount,
      pollOptions: pollOptionsData,
      comments: safeComments,
    };

    return NextResponse.json(safePost);
  } catch (error) {
    console.error("Error fetching post:", error);
    return NextResponse.json({ error: "Failed to fetch post" }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: RouteParams) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const { id } = await params;
    const db = getDb();


    const targetPost = await db.query.posts.findFirst({
      where: eq(posts.id, id),
    });

    if (!targetPost) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    if (targetPost.status === "DELETED") {
      return NextResponse.json({ error: "Cannot edit a deleted post" }, { status: 400 });
    }

    const hasPermission = await verifyPostOwnership(targetPost, profile);
    if (!hasPermission) {
      return NextResponse.json({ error: "Forbidden. You can only edit your own posts." }, { status: 403 });
    }

    const refusal = postEditRefusal(targetPost.status, profile);
    if (refusal) {
      return NextResponse.json({ error: refusal.error }, { status: refusal.status });
    }

    const payload = await req.json().catch(() => ({}));
    const { body, title, scope } = payload as {
      body?: string;
      title?: string | null;
      scope?: unknown;
    };

    if (typeof body !== "string" || body.trim().length === 0) {
      return NextResponse.json({ error: "Post body cannot be empty" }, { status: 400 });
    }

    if (scope !== undefined && scope !== null && !isPostScope(scope)) {
      return NextResponse.json({ error: "Invalid scope" }, { status: 400 });
    }

    if (body.length > MAX_POST_CHARS) {
      return NextResponse.json(
        { error: `Post body cannot exceed ${MAX_POST_CHARS} characters` },
        { status: 400 }
      );
    }

    const trimmedBody = body.trim();
    const trimmedTitle = typeof title === "string" ? (title.trim() ? title.trim() : null) : targetPost.title;

    // Run content safety & moderation check
    const safety = runSafetyCheck({ title: trimmedTitle || undefined, body: trimmedBody });
    if (safety.blocked) {
      return NextResponse.json(
        { error: safety.messages.join(" "), messages: safety.messages, riskScore: safety.riskScore },
        { status: 400 }
      );
    }

    const decision = await decideEditedPost(profile, {
      text: `${trimmedTitle ?? ""}\n${trimmedBody}`,
      safety,
      anonymous: targetPost.isAnonymous,
      postId: targetPost.id,
    });
    if (!decision.ok) {
      return NextResponse.json({ error: decision.message, code: "POSTS_WAITING" }, { status: 429 });
    }

    const [updatedPost] = await db
      .update(posts)
      .set({
        body: trimmedBody,
        title: trimmedTitle,
        scope: isPostScope(scope) ? scope : targetPost.scope,
        isEdited: true,
        updatedAt: new Date(),
        // Keep moderation's decision: an edit never republishes a hidden, held
        // or archived post. It can only send a live post into review.
        status: editedPostStatus(targetPost.status, decision.status) as typeof posts.$inferSelect.status,
        riskScore: decision.riskScore,
      })
      .where(eq(posts.id, id))
      .returning();

    // Fire-and-forget vector re-indexing into Qdrant
    indexPostVector({
      id: updatedPost.id,
      title: updatedPost.title,
      body: updatedPost.body,
      type: updatedPost.type,
      scope: updatedPost.scope,
      isAnonymous: updatedPost.isAnonymous,
      institutionId: updatedPost.institutionId,
      authorId: updatedPost.authorId,
    }).catch((err) => console.warn("Vector update error:", err));

    return NextResponse.json({
      success: true,
      message: "Post updated successfully",
      post: updatedPost,
    });
  } catch (error) {
    console.error("Error updating post:", error);
    return NextResponse.json({ error: "Failed to update post" }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: RouteParams) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const { id } = await params;
    const db = getDb();


    const targetPost = await db.query.posts.findFirst({
      where: eq(posts.id, id),
    });

    if (!targetPost) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const hasPermission = await verifyPostOwnership(targetPost, profile);
    if (!hasPermission) {
      return NextResponse.json({ error: "Forbidden. You can only delete your own posts." }, { status: 403 });
    }

    if (targetPost.status === "DELETED") {
      return NextResponse.json({ success: true, message: "Post deleted successfully" });
    }

    // Mark as DELETED to maintain referential integrity with reposts/comments or delete cleanly.
    // The status guard makes a double delete a no-op, so points are reversed once.
    const [deleted] = await db
      .update(posts)
      .set({ status: "DELETED" })
      .where(and(eq(posts.id, id), ne(posts.status, "DELETED")))
      .returning({ id: posts.id });

    if (deleted) {
      await deleteNotificationsForPost(id);
      const isStaff = isStaffRole(profile.role);
      const isOwner = targetPost.authorId === profile.id || (targetPost.isAnonymous && !targetPost.authorId);
      try {
        await reversePostPoints(
          targetPost,
          postPointsHolder(targetPost, { id: profile.id, isStaff, isOwner })
        );
      } catch (err) {
        console.warn("Post points reversal failed:", err);
      }
    }

    return NextResponse.json({ success: true, message: "Post deleted successfully" });
  } catch (error) {
    console.error("Error deleting post:", error);
    return NextResponse.json({ error: "Failed to delete post" }, { status: 500 });
  }
}
