import { isCampusOnlyPost, viewerCanReadPost } from "@/server/posts/post-visibility";
import { PUBLIC_PROFILE_COLUMNS } from "@/server/social/profile-columns";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { MAX_POST_CHARS } from "@/config/feed";
import { getDb } from "@/server/db";
import { posts } from "@/server/db/schema";
import { requireProfile } from "@/server/auth/require-profile";
import { runInBackground } from "@/server/platform/background";
import { isConfession } from "@/lib/content/confession-privacy";
import { decidePostStatus } from "@/server/moderation/post-status";
import { runSafetyCheck } from "@/server/moderation/rules";
import { createNotification } from "@/server/notifications/notifications";
import { requireCapability } from "@/server/auth/trust-server";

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
    const data = (await req.json().catch(() => ({}))) as { commentary?: unknown };
    const commentary = typeof data.commentary === "string" ? data.commentary.trim() : "";
    if (commentary.length > MAX_POST_CHARS) {
      return NextResponse.json({ error: `A repost cannot exceed ${MAX_POST_CHARS} characters` }, { status: 400 });
    }

    const db = getDb();

    const capabilityBlocked = await requireCapability(profile, "post");
    if (capabilityBlocked) return capabilityBlocked;

    // Fetch original post
    const originalPost = await db.query.posts.findFirst({
      where: eq(posts.id, id),
      with: { author: { columns: PUBLIC_PROFILE_COLUMNS } },
    });

    if (!originalPost) {
      return NextResponse.json({ error: "Original post not found" }, { status: 404 });
    }

    // Only live posts can be reposted, and a private community's posts never leave it:
    // the repost copies the body into a public row.
    if (originalPost.status !== "PUBLISHED" || !(await viewerCanReadPost(db, originalPost, null))) {
      return NextResponse.json({ error: "This post can't be reposted" }, { status: 403 });
    }

    // A post for one college stays there: only its own students can repost it, to the same audience.
    const campusOnly = isCampusOnlyPost(originalPost);
    if (campusOnly && profile.institutionId !== originalPost.institutionId) {
      return NextResponse.json({ error: "Only students at that college can repost this" }, { status: 403 });
    }

    // Words added to a repost are a post of their own, so they get the same checks.
    const safety = runSafetyCheck({ body: commentary });
    if (safety.blocked) {
      return NextResponse.json({ error: safety.messages.join(" "), messages: safety.messages }, { status: 400 });
    }
    const decision = commentary
      ? await decidePostStatus(profile, { text: commentary, safety, anonymous: false })
      : ({ ok: true, status: "PUBLISHED", riskScore: 0 } as const);
    if (!decision.ok) {
      return NextResponse.json({ error: decision.message, code: "POSTS_WAITING" }, { status: 429 });
    }

    // Insert new post into DB with repostOfId DB flag
    const [repostedPost] = await db
      .insert(posts)
      .values({
        authorId: profile.id,
        institutionId: profile.institutionId || originalPost.institutionId,
        body: commentary || originalPost.body,
        type: originalPost.type,
        scope: campusOnly ? "CAMPUS" : "GLOBAL",
        repostOfId: originalPost.id,
        repostComment: commentary || null,
        isAnonymous: false,
        status: decision.status,
        riskScore: decision.riskScore,
      })
      .returning();

    // Trigger REPOST notification to original author
    if (decision.status === "PUBLISHED" && originalPost.authorId && originalPost.authorId !== profile.id) {
      runInBackground(
        createNotification({
          userId: originalPost.authorId,
          actorId: profile.id,
          type: "REPOST",
          referenceId: originalPost.id,
          previewText: commentary || originalPost.body,
          // A repost of a confession is shown without its reposter's name, so
          // the notification must not name them either.
          anonymous: isConfession(originalPost),
        }),
        "repost notification"
      );
    }

    return NextResponse.json(repostedPost, { status: 201 });
  } catch (error) {
    console.error("Error creating repost:", error);
    return NextResponse.json({ error: "Failed to create repost" }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: RouteParams) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const { id } = await params;
    const db = getDb();


    const repost = await db.query.posts.findFirst({
      where: eq(posts.id, id),
      columns: {
        id: true,
        authorId: true,
        repostOfId: true,
      },
    });

    if (!repost) {
      return NextResponse.json({ error: "Repost not found" }, { status: 404 });
    }

    if (!repost.repostOfId) {
      return NextResponse.json({ error: "This post is not a repost" }, { status: 400 });
    }

    if (repost.authorId !== profile.id) {
      return NextResponse.json({ error: "You can only undo your own repost" }, { status: 403 });
    }

    const [removed] = await db
      .delete(posts)
      .where(and(eq(posts.id, repost.id), eq(posts.authorId, profile.id)))
      .returning({ id: posts.id });

    if (!removed) {
      return NextResponse.json({ error: "Repost could not be removed" }, { status: 409 });
    }

    return NextResponse.json({ success: true, repostId: removed.id });
  } catch (error) {
    console.error("Error undoing repost:", error);
    return NextResponse.json({ error: "Failed to undo repost" }, { status: 500 });
  }
}
