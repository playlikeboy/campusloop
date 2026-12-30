import { and, eq, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { eventRegistrations, events } from "@/server/db/schema";
import { requireProfile } from "@/server/auth/require-profile";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string; regId: string }>;
}

export async function PATCH(req: Request, { params }: RouteParams) {
  try {
    const { id, regId } = await params;
    const auth = await requireProfile();
    if (!auth.ok) return auth.response;
    const { profile } = auth;
    const db = getDb();

    const event = await db.query.events.findFirst({
      where: or(eq(events.id, id), eq(events.slug, id)),
    });

    if (!event) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }

    // Only organizer or Admin can update registration status
    if (event.organizerProfileId !== profile.id && profile.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json();
    const { status } = body as { status?: string };

    if (!status || !["CONFIRMED", "WAITLISTED", "ATTENDED", "CANCELLED"].includes(status)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }

    const [updated] = await db
      .update(eventRegistrations)
      .set({ status })
      // Scoped to this event: organizer rights on :id must not reach registrations of other events.
      .where(and(eq(eventRegistrations.id, regId), eq(eventRegistrations.eventId, event.id)))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Registration not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, registration: updated });
  } catch (error) {
    console.error("PATCH /api/events/[id]/registrations/[regId] error:", error);
    return NextResponse.json({ error: "Failed to update registration status" }, { status: 500 });
  }
}
