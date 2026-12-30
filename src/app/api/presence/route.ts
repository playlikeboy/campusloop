import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { userProfiles } from "@/server/db/schema";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { HEARTBEAT_INTERVAL_MS } from "@/lib/chat/presence";
import { readRequestGeo, recordIpLocation } from "@/server/geo/location";
import { recordHeartbeat } from "@/server/social/presence-server";

export const dynamic = "force-dynamic";

/** Heartbeat: marks the signed-in student as present right now. */
export async function POST(req: Request) {
  try {
    const user = await hexclaveServerApp.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const db = getDb();
    const profile = await db.query.userProfiles.findFirst({
      where: eq(userProfiles.userId, user.id),
      columns: { id: true },
    });

    if (!profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }

    await recordHeartbeat(profile.id);
    // City-level IP geo, throttled to one write per 6h; never blocks presence.
    await recordIpLocation(profile.id, readRequestGeo(req)).catch(() => {});

    return NextResponse.json({ ok: true, nextHeartbeatMs: HEARTBEAT_INTERVAL_MS });
  } catch (error) {
    console.error("POST /api/presence error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
