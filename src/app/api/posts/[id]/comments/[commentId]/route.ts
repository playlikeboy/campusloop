import { and, eq, ne, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { anonIdentityVault, comments } from "@/server/db/schema";
import { deriveAnonHandle, openSealedIdentity } from "@/server/posts/anonymity";
import { awardPoints } from "@/server/social/gamification-server";
import { canDeleteOwnContent } from "@/server/posts/post-rules";
import { requireProfile } from "@/server/auth/require-profile";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string; commentId: string }>;
}

/** Loop Points a comment earned its author (see POST /api/posts/[id]/comments). */
const COMMENT_POINTS = 2;

/**
 * Delete a comment (its author or staff). Soft delete: status becomes DELETED,
 * so replies keep their parent row. The parent's reply count drops by one and
 * the author's comment points are taken back.
 */
export async function DELETE(_req: Request, { params }: RouteParams) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const { id: postId, commentId } = await params;
    const db = getDb();

    const comment = await db.query.comments.findFirst({
      where: and(eq(comments.id, commentId), eq(comments.postId, postId)),
    });
    if (!comment || comment.status === "DELETED") {
      return NextResponse.json({ error: "Comment not found" }, { status: 404 });
    }

    // Anonymous comments have no author id: the owner is whoever the sealed
    // vault entry for the comment's handle opens to.
    let ownerId = comment.authorId;
    if (!ownerId && comment.isAnonymous && comment.pseudonym) {
      const myHandle = profile.anonymousUsername || deriveAnonHandle(profile.id);
      if (comment.pseudonym === myHandle) {
        try {
          const vault = await db.query.anonIdentityVault.findFirst({
            where: eq(anonIdentityVault.handle, comment.pseudonym),
          });
          ownerId = vault?.sealedIdentity ? openSealedIdentity(vault.sealedIdentity) : profile.id;
        } catch {
          ownerId = profile.id;
        }
      }
    }

    if (!canDeleteOwnContent(ownerId, profile)) {
      return NextResponse.json({ error: "You can only delete your own comments" }, { status: 403 });
    }

    // The status guard makes a double delete a no-op, so counts move once.
    const [deleted] = await db
      .update(comments)
      .set({ status: "DELETED", updatedAt: new Date() })
      .where(and(eq(comments.id, commentId), ne(comments.status, "DELETED")))
      .returning({ id: comments.id });

    if (deleted) {
      if (comment.parentId && comment.status === "PUBLISHED") {
        await db
          .update(comments)
          .set({ repliesCount: sql`GREATEST(${comments.repliesCount} - 1, 0)` })
          .where(eq(comments.id, comment.parentId));
      }
      if (ownerId) {
        try {
          await awardPoints(ownerId, -COMMENT_POINTS, "DELETE_COMMENT", { bypassCaps: true });
        } catch (err) {
          console.warn("Comment points reversal failed:", err);
        }
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/posts/[id]/comments/[commentId] error:", error);
    return NextResponse.json({ error: "Failed to delete comment" }, { status: 500 });
  }
}
