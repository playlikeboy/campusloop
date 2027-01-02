import { findOrCreateDirectConversation } from "@/server/chat/direct-conversation";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import {
  messages,
  swipes,
  userProfiles,
} from "@/server/db/schema";
import { ageStatus } from "@/lib/dates/age";
import { requireAdult } from "@/server/dating/dating-age";
import { requireProfile } from "@/server/auth/require-profile";
import { createNotification } from "@/server/notifications/notifications";
import { requireCapability } from "@/server/auth/trust-server";

export async function POST(req: Request) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;
    const ageBlocked = await requireAdult(profile);
    if (ageBlocked) return ageBlocked;

    const db = getDb();

    const capabilityBlocked = await requireCapability(profile, "campus_match");
    if (capabilityBlocked) return capabilityBlocked;

    const body = (await req.json().catch(() => ({}))) as {
      targetId?: unknown;
      targetUserId?: unknown;
      direction?: unknown;
      action?: unknown;
    };

    const rawTarget = body.targetId || body.targetUserId;
    if (typeof rawTarget !== "string" || rawTarget.trim().length === 0) {
      return NextResponse.json({ error: "Missing targetId parameter" }, { status: 400 });
    }

    const targetId = rawTarget.trim();

    if (targetId === profile.id) {
      return NextResponse.json({ error: "You cannot swipe on yourself" }, { status: 400 });
    }

    // Verify target exists and is ACTIVE
    const targetProfile = await db.query.userProfiles.findFirst({
      where: eq(userProfiles.id, targetId),
    });

    // Members under 18 get the same answer as a missing profile, so it never says anything about their age.
    if (!targetProfile || ageStatus(targetProfile.dob) === "minor") {
      return NextResponse.json({ error: "Target profile not found" }, { status: 404 });
    }

    if (targetProfile.status !== "ACTIVE") {
      return NextResponse.json({ error: "Target profile is not active" }, { status: 400 });
    }

    // Validate direction against exact allowlist ("LIKE", "PASS")
    let rawDir: string | undefined;
    if (typeof body.direction === "string") {
      rawDir = body.direction.trim().toUpperCase();
    } else if (typeof body.action === "string") {
      rawDir = body.action.trim().toUpperCase();
    }

    if (!rawDir || (rawDir !== "LIKE" && rawDir !== "PASS")) {
      return NextResponse.json(
        { error: "Invalid direction. Direction must be either 'LIKE' or 'PASS'" },
        { status: 400 }
      );
    }

    const direction: "LIKE" | "PASS" = rawDir;

    // Upsert so changing your mind (e.g. like-back after an old pass) works
    await db
      .insert(swipes)
      .values({
        swiperId: profile.id,
        targetId,
        direction,
      })
      .onConflictDoUpdate({
        target: [swipes.swiperId, swipes.targetId],
        set: { direction },
      });

    // Check if it's a mutual LIKE
    if (direction === "LIKE") {
      const mutual = await db.query.swipes.findFirst({
        where: and(
          eq(swipes.swiperId, targetId),
          eq(swipes.targetId, profile.id),
          eq(swipes.direction, "LIKE")
        ),
      });

      if (mutual) {
        // The pair's one DIRECT chat, keyed by direct_key so concurrent swipes
        // (or an existing DM) never produce a second thread.
        const direct = await findOrCreateDirectConversation(profile.id, targetId);
        if (!direct) throw new Error("Could not open the match chat");
        const conversationId = direct.id;
        const isNewMatch = direct.created;

        if (isNewMatch) {
          // Send match greeting
          await db.insert(messages).values({
            conversationId,
            senderId: profile.id,
            body: "You matched! You both liked each other. Say hello.",
          });
        }

        // Only send push notifications for newly created match conversations
        if (isNewMatch) {
          const matchBlurb = "You matched on Campus Match. Say hello in chat.";

          await Promise.all([
            createNotification({
              userId: profile.id,
              actorId: targetId,
              type: "MATCH",
              referenceId: conversationId,
              previewText: matchBlurb,
              silent: true,
            }),
            createNotification({
              userId: targetId,
              actorId: profile.id,
              type: "MATCH",
              referenceId: conversationId,
              previewText: matchBlurb,
            }),
          ]);
        }

        return NextResponse.json({
          matched: true,
          conversationId,
          matchedUser: {
            displayName: targetProfile.displayName,
            avatarUrl: targetProfile.avatarUrl,
          },
        });
      }
    }

    return NextResponse.json({ matched: false });
  } catch (error) {
    console.error("Error logging dating swipe:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

/**
 * Undo / reset swipes.
 * With `?targetId=`: removes just that one swipe (the Rewind button).
 * Without: clears the passes, so skipped profiles return. Matches are read from likes, so likes stay.
 */
export async function DELETE(req: Request) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;
    const ageBlocked = await requireAdult(profile);
    if (ageBlocked) return ageBlocked;

    const db = getDb();

    const { searchParams } = new URL(req.url);
    const targetId = searchParams.get("targetId");

    if (targetId) {
      await db.delete(swipes).where(and(eq(swipes.swiperId, profile.id), eq(swipes.targetId, targetId)));
      return NextResponse.json({ success: true, message: "Swipe undone" });
    }

    await db.delete(swipes).where(and(eq(swipes.swiperId, profile.id), eq(swipes.direction, "PASS")));

    return NextResponse.json({ success: true, message: "Swipes reset successfully" });
  } catch (error) {
    console.error("Error resetting swipes:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
