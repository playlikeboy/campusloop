import { and, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { stories } from "@/server/db/schema";
import { canDeleteOwnContent } from "@/server/posts/post-rules";
import { requireProfile } from "@/server/auth/require-profile";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * Delete a story (owner or staff). Soft delete: `deleted_at` is set and every
 * story read (tray, viewer, archive, highlights) skips the row.
 */
export async function DELETE(_req: Request, { params }: RouteParams) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const { id } = await params;
    const db = getDb();

    const story = await db.query.stories.findFirst({
      where: eq(stories.id, id),
      columns: { id: true, userId: true, deletedAt: true },
    });
    if (!story || story.deletedAt) {
      return NextResponse.json({ error: "Story not found" }, { status: 404 });
    }
    if (!canDeleteOwnContent(story.userId, profile)) {
      return NextResponse.json({ error: "You can only delete your own stories" }, { status: 403 });
    }

    await db
      .update(stories)
      .set({ deletedAt: new Date() })
      .where(and(eq(stories.id, id), isNull(stories.deletedAt)));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/stories/[id] error:", error);
    return NextResponse.json({ error: "Failed to delete story" }, { status: 500 });
  }
}
