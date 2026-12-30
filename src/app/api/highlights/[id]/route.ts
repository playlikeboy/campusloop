import { PUBLIC_PROFILE_COLUMNS } from "@/server/social/profile-columns";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { canViewStoriesOf } from "@/server/stories/access";
import { getDb } from "@/server/db";
import { storyHighlights } from "@/server/db/schema";
import { requireProfile } from "@/server/auth/require-profile";
import { loadHighlightStories } from "@/server/stories/highlight-stories";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(_req: Request, { params }: RouteParams) {
  try {
    const auth = await requireProfile();
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const { id } = await params;
    const db = getDb();

    const highlight = await db.query.storyHighlights.findFirst({
      where: eq(storyHighlights.id, id),
      with: {
        user: { columns: PUBLIC_PROFILE_COLUMNS },
      },
    });

    if (!highlight?.user || !(await canViewStoriesOf(profile.id, highlight.user))) {
      return NextResponse.json({ error: "Highlight not found" }, { status: 404 });
    }

    // Keeps the order the owner picked
    const storyIds = highlight.storyIds ?? [];
    const storiesById = await loadHighlightStories(storyIds, profile.id);

    return NextResponse.json({
      id: highlight.id,
      title: highlight.title,
      coverUrl: highlight.coverUrl,
      author: highlight.user,
      stories: storyIds.flatMap((storyId) => storiesById.get(storyId) ?? []),
    });
  } catch (error) {
    console.error("Error fetching highlight details:", error);
    return NextResponse.json({ error: "Failed to fetch highlight" }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: RouteParams) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const { id } = await params;
    const db = getDb();

    const highlight = await db.query.storyHighlights.findFirst({
      where: eq(storyHighlights.id, id),
    });

    if (!highlight) {
      return NextResponse.json({ error: "Highlight not found" }, { status: 404 });
    }

    if (highlight.userId !== profile.id && profile.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await db.delete(storyHighlights).where(eq(storyHighlights.id, id));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting highlight:", error);
    return NextResponse.json({ error: "Failed to delete highlight" }, { status: 500 });
  }
}
