import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { canViewStoriesOf } from "@/server/stories/access";
import { getDb } from "@/server/db";
import { stories, storyHighlights, userProfiles } from "@/server/db/schema";
import { isAllowedUploadUrl } from "@/server/posts/post-rules";
import { requireProfile } from "@/server/auth/require-profile";
import { requireCapability } from "@/server/auth/trust-server";
import { loadHighlightStories } from "@/server/stories/highlight-stories";

export const dynamic = "force-dynamic";

/**
 * GET /api/highlights?userId= | ?username= — someone's highlights, or your own
 * without a query. Signed-in members only: logged-out profiles don't show them.
 */
export async function GET(req: Request) {
  try {
    const auth = await requireProfile();
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const { searchParams } = new URL(req.url);
    const queryUserId = searchParams.get("userId");
    const queryUsername = searchParams.get("username");

    const db = getDb();
    const owner =
      queryUserId || queryUsername
        ? await db.query.userProfiles.findFirst({
            where: queryUserId ? eq(userProfiles.id, queryUserId) : eq(userProfiles.username, queryUsername ?? ""),
            columns: { id: true, status: true },
          })
        : profile;

    // An empty list, not an error, so a block is never announced.
    if (!owner || !(await canViewStoriesOf(profile.id, owner))) {
      return NextResponse.json([]);
    }

    const highlights = await db.query.storyHighlights.findMany({
      where: eq(storyHighlights.userId, owner.id),
      orderBy: [desc(storyHighlights.createdAt)],
      limit: 100,
    });

    const storiesById = await loadHighlightStories(
      highlights.flatMap((h) => h.storyIds ?? []),
      profile.id
    );

    const formatted = highlights.map((h) => {
      const storyIds = h.storyIds ?? [];
      const populatedStories = storyIds.flatMap((id) => storiesById.get(id) ?? []);

      return {
        id: h.id,
        title: h.title,
        coverUrl: h.coverUrl || populatedStories.find((s) => s.mediaUrl)?.mediaUrl || null,
        storiesCount: storyIds.length,
        stories: populatedStories,
        createdAt: h.createdAt,
      };
    });

    return NextResponse.json(formatted);
  } catch (error) {
    console.error("Error fetching highlights:", error);
    return NextResponse.json({ error: "Failed to fetch highlights" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const db = getDb();

    const capabilityBlocked = await requireCapability(profile, "stories");
    if (capabilityBlocked) return capabilityBlocked;

    const data = await req.json();
    const { title, coverUrl, storyIds } = data as {
      title?: string;
      coverUrl?: string;
      storyIds?: string[];
    };

    if (!title?.trim()) {
      return NextResponse.json({ error: "Highlight title is required" }, { status: 400 });
    }

    if (!storyIds || !Array.isArray(storyIds) || storyIds.length === 0) {
      return NextResponse.json({ error: "At least one story must be selected" }, { status: 400 });
    }

    if (coverUrl && !isAllowedUploadUrl(coverUrl)) {
      return NextResponse.json({ error: "The cover must be a photo uploaded through CampusLoop." }, { status: 400 });
    }

    // Verify all stories belong to this user
    const userStories = await db.query.stories.findMany({
      where: and(inArray(stories.id, storyIds), isNull(stories.deletedAt)),
    });

    const validStoryIds = userStories.filter((s) => s.userId === profile.id).map((s) => s.id);

    if (validStoryIds.length === 0) {
      return NextResponse.json({ error: "No valid stories found for user" }, { status: 400 });
    }

    const [newHighlight] = await db
      .insert(storyHighlights)
      .values({
        userId: profile.id,
        title: title.trim().slice(0, 30),
        coverUrl: coverUrl || null,
        storyIds: validStoryIds,
      })
      .returning();

    return NextResponse.json({ success: true, highlight: newHighlight });
  } catch (error) {
    console.error("Error creating highlight:", error);
    return NextResponse.json({ error: "Failed to create highlight" }, { status: 500 });
  }
}
