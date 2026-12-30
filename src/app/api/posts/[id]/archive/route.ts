import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { posts } from "@/server/db/schema";
import { ARCHIVE_REFUSED, toggledArchiveStatus } from "@/server/posts/post-rules";
import { requireProfile } from "@/server/auth/require-profile";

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


    const targetPost = await db.query.posts.findFirst({
      where: eq(posts.id, id),
    });

    if (!targetPost) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const isAuthor = targetPost.authorId === profile.id;
    const isAdmin = profile.role === "ADMIN";

    if (!isAuthor && !isAdmin) {
      return NextResponse.json({ error: "Forbidden. You can only archive your own posts." }, { status: 403 });
    }

    const newStatus = toggledArchiveStatus(targetPost.status);
    if (!newStatus) return NextResponse.json({ error: ARCHIVE_REFUSED }, { status: 409 });

    await db.update(posts).set({ status: newStatus }).where(eq(posts.id, id));

    return NextResponse.json({
      success: true,
      isArchived: newStatus === "ARCHIVED",
      status: newStatus,
      message:
        newStatus === "ARCHIVED"
          ? "Post archived to your private archive."
          : "Post restored and published to feeds.",
    });
  } catch (error) {
    console.error("Error toggling post archive:", error);
    return NextResponse.json({ error: "Failed to update archive status" }, { status: 500 });
  }
}
