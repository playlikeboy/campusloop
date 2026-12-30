import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { stories } from "@/server/db/schema";
import { requireProfile } from "@/server/auth/require-profile";
import { getStoryTray } from "@/server/stories/stories-tray";
import { requireCapability } from "@/server/auth/trust-server";
import { refuseMemberLink } from "@/server/moderation/member-spam";
import { runSafetyCheck } from "@/server/moderation/rules";
import { isAllowedUploadUrl } from "@/server/posts/post-rules";
import { storyLifetimeHours } from "@/server/plans/perks";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    // Self first, then the people the viewer follows, ranked by closeness.
    const rankedResult = await getStoryTray(profile.id);

    return NextResponse.json(rankedResult);
  } catch (error) {
    console.error("Error fetching stories:", error);
    return NextResponse.json({ error: "Failed to fetch stories" }, { status: 500 });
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
    const { text, backgroundColor, mediaUrl } = data as {
      text?: string;
      backgroundColor?: string;
      mediaUrl?: string;
    };

    if (!text && !mediaUrl) {
      return NextResponse.json({ error: "Add some text or a photo to your story." }, { status: 400 });
    }
    if (text !== undefined && text !== null && typeof text !== "string") {
      return NextResponse.json({ error: "Invalid story text." }, { status: 400 });
    }
    if (typeof text === "string" && text.length > 2000) {
      return NextResponse.json({ error: "Your story text is too long. Keep it under 2,000 characters." }, { status: 400 });
    }
    if (mediaUrl !== undefined && mediaUrl !== null && mediaUrl !== "" && !isAllowedUploadUrl(mediaUrl)) {
      return NextResponse.json({ error: "Photos must be uploaded through CampusLoop." }, { status: 400 });
    }

    // Stories have no review queue, so anything the checker would hold or block is refused.
    const linkRefused = refuseMemberLink(profile, text);
    if (linkRefused) return linkRefused;
    if (typeof text === "string" && text.trim()) {
      const safety = runSafetyCheck({ body: text });
      if (safety.blocked || safety.status !== "PUBLISHED") {
        return NextResponse.json(
          {
            error: safety.messages.join(" ") || "This story can't be shared. Edit the text and try again.",
            messages: safety.messages,
          },
          { status: 400 }
        );
      }
    }

    // Plus keeps stories up 48h, Pro 72h (src/server/plans/perks.ts).
    const expiresAt = new Date(Date.now() + storyLifetimeHours(profile) * 3_600_000);

    const [newStory] = await db
      .insert(stories)
      .values({
        userId: profile.id,
        text: text || null,
        backgroundColor: (typeof backgroundColor === "string" && backgroundColor.slice(0, 200)) || "bg-story-field",
        mediaUrl: isAllowedUploadUrl(mediaUrl) ? mediaUrl : null,
        expiresAt,
      })
      .returning();

    return NextResponse.json(newStory, { status: 201 });
  } catch (error) {
    console.error("Error creating story:", error);
    return NextResponse.json({ error: "Failed to create story" }, { status: 500 });
  }
}
