import { and, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { comments, reports } from "@/server/db/schema";
import { requireProfile } from "@/server/auth/require-profile";
import { logAdminEvent } from "@/server/telegram/admin-log";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string; commentId: string }>;
}

/** This many different people reporting a comment sends it to the review queue. */
const REPORTERS_TO_HOLD = 5;

/** Report a comment. Same rules as POST /api/posts/[id]/report. Body: { reason, details? }. */
export async function POST(req: Request, { params }: RouteParams) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const { id: postId, commentId } = await params;
    const db = getDb();

    const comment = await db.query.comments.findFirst({
      where: and(eq(comments.id, commentId), eq(comments.postId, postId)),
      columns: { id: true, status: true, authorId: true },
    });
    if (!comment || comment.status === "DELETED") {
      return NextResponse.json({ error: "Comment not found" }, { status: 404 });
    }
    if (comment.authorId === profile.id) {
      return NextResponse.json({ error: "You can't report your own comment" }, { status: 400 });
    }

    const { reason, details } = (await req.json().catch(() => ({}))) as { reason?: unknown; details?: unknown };
    if (typeof reason !== "string" || !reason.trim()) {
      return NextResponse.json({ error: "Reason is required" }, { status: 400 });
    }

    const isThisComment = and(eq(reports.targetId, commentId), eq(reports.targetType, "COMMENT"));
    const existing = await db.query.reports.findFirst({
      where: and(eq(reports.reporterId, profile.id), isThisComment),
      columns: { id: true },
    });
    if (existing) {
      return NextResponse.json({ error: "You have already reported this comment" }, { status: 409 });
    }

    await db.insert(reports).values({
      reporterId: profile.id,
      targetType: "COMMENT",
      targetId: commentId,
      reason: reason.trim().slice(0, 500),
      details: typeof details === "string" && details.trim() ? details.trim().slice(0, 2000) : null,
      status: "OPEN",
    });
    logAdminEvent({ type: "report", reporterId: profile.id, reason, targetType: "COMMENT" });

    const [reporters] = await db
      .select({ count: sql<number>`count(DISTINCT ${reports.reporterId})::int` })
      .from(reports)
      .where(isThisComment);
    if ((reporters?.count ?? 0) >= REPORTERS_TO_HOLD && comment.status === "PUBLISHED") {
      await db.update(comments).set({ status: "PENDING_REVIEW" }).where(eq(comments.id, commentId));
    }

    return NextResponse.json({ message: "Comment reported" }, { status: 201 });
  } catch (error) {
    console.error("POST /api/posts/[id]/comments/[commentId]/report error:", error);
    return NextResponse.json({ error: "Failed to submit report" }, { status: 500 });
  }
}
