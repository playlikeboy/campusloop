import { and, eq, ne, or, sql } from "drizzle-orm";
import { NextResponse } from "next/server";

import { getDb } from "@/server/db";
import { eventRegistrations, events, userProfiles } from "@/server/db/schema";
import { type RegistrationInput, registerForEvent } from "@/server/events/event-registration";
import { runInBackground } from "@/server/platform/background";
import { createNotification } from "@/server/notifications/notifications";
import { doubledForPlan } from "@/server/plans/perks";
import { recordStreakActivity } from "@/server/streaks/streak-service";
import { getCachedAuthUser } from "@/server/platform/server-cache";
import { requireCapability } from "@/server/auth/trust-server";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCachedAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const db = getDb();
    const profile = await db.query.userProfiles.findFirst({
      where: eq(userProfiles.userId, user.id),
      with: {
        institution: true,
      },
    });

    if (!profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }

    // Capability check: Must be able to participate
    const capabilityBlocked = await requireCapability(profile, "events_register");
    if (capabilityBlocked) return capabilityBlocked;

    const body = ((await req.json().catch(() => ({}))) || {}) as RegistrationInput;
    const result = await registerForEvent(profile, id, body);
    if (!result.ok) return NextResponse.json(result.body, { status: result.status });

    const { event, registration } = result;
    if (!result.isNew) return NextResponse.json({ message: "Already registered", registration });

    // Award Loop Points for registering
    try {
      // Plus / Pro: 2x Loop Points from events.
      const reward = doubledForPlan(profile, "EVENT_REGISTER", event.loopPointsReward || 25);
      await db
        .update(userProfiles)
        .set({ points: sql`${userProfiles.points} + ${reward}` })
        .where(eq(userProfiles.id, profile.id));
    } catch {
      // Non-blocking
    }

    runInBackground(
      recordStreakActivity({
        userId: profile.id,
        eventType: "EVENT_RSVP",
        sourceEntityId: event.id,
      }),
      "streak activity"
    );

    // Create confirmation notification. Silent: the student just tapped
    // Register and is reading the success state — the row is a receipt for
    // later, not something worth buzzing their phone about.
    await createNotification({
      userId: profile.id,
      actorId: event.organizerProfileId,
      type: "EVENT_REGISTRATION",
      referenceId: event.id,
      previewText: `You are officially registered for ${event.title} organized by ${event.clubName}!`,
      silent: true,
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: "Successfully registered for event!",
      registration,
      pointsEarned: event.loopPointsReward || 25,
    });
  } catch (error) {
    console.error("POST /api/events/[id]/register error:", error);
    return NextResponse.json({ error: "Failed to register for event" }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCachedAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const db = getDb();
    const profile = await db.query.userProfiles.findFirst({
      where: eq(userProfiles.userId, user.id),
    });

    if (!profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }

    const event = await db.query.events.findFirst({
      where: or(eq(events.id, id), eq(events.slug, id)),
    });

    if (!event) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }

    // The row of a person whom the organizer removed stays. Without it they could register again.
    await db
      .delete(eventRegistrations)
      .where(
        and(
          eq(eventRegistrations.eventId, event.id),
          eq(eventRegistrations.profileId, profile.id),
          ne(eventRegistrations.status, "CANCELLED")
        )
      );

    return NextResponse.json({ success: true, message: "Registration cancelled" });
  } catch (error) {
    console.error("DELETE /api/events/[id]/register error:", error);
    return NextResponse.json({ error: "Failed to cancel registration" }, { status: 500 });
  }
}
