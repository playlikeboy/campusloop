import { and, desc, eq, gt, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { callSessions, conversationParticipants } from "@/server/db/schema";
import { isBlockedEitherWay } from "@/server/social/blocks";
import { ringCutoff } from "@/lib/calls/call-rules";
import { clubLetsIn } from "@/server/chat/chat-auth";
import { minorContactRefusal } from "@/server/chat/minor-contact";
import { requireProfile } from "@/server/auth/require-profile";
import { requireCapability } from "@/server/auth/trust-server";
import { trackUserBehavior } from "@/server/platform/user-behavior";
import { getIncomingCall, setIncomingCall } from "@/server/calls/incoming";

export const dynamic = "force-dynamic";

// POST /api/calls — Create or initiate a call session
export async function POST(req: Request) {
  try {
    const auth = await requireProfile();
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const body = (await req.json().catch(() => ({}))) as {
      receiverId?: unknown;
      conversationId?: unknown;
      type?: unknown;
      context?: unknown;
      callerPeerId?: unknown;
    };
    const { receiverId, conversationId } = body;
    const type = body.type === "audio" ? "audio" : "video";
    const callerPeerId = typeof body.callerPeerId === "string" ? body.callerPeerId.slice(0, 100) : null;

    if (typeof receiverId !== "string" || !receiverId) {
      return NextResponse.json({ error: "receiverId is required" }, { status: 400 });
    }
    if (receiverId === profile.id) {
      return NextResponse.json({ error: "You can't call yourself." }, { status: 400 });
    }
    // Calls belong to a chat. Any other context would skip the membership check
    // below and let one member ring any profile.
    if (body.context !== undefined && body.context !== "chat") {
      return NextResponse.json({ error: "Calls start from a chat." }, { status: 400 });
    }
    if (typeof conversationId !== "string" || !conversationId) {
      return NextResponse.json({ error: "conversationId is required" }, { status: 400 });
    }

    const capabilityBlocked = await requireCapability(profile, "chat_dm");
    if (capabilityBlocked) return capabilityBlocked;

    // 1. Verify block relationship
    if (await isBlockedEitherWay(profile.id, receiverId)) {
      return NextResponse.json({ error: "Cannot connect call due to block restrictions." }, { status: 403 });
    }
    const contactRefusal = await minorContactRefusal(profile, receiverId);
    if (contactRefusal) return NextResponse.json({ error: contactRefusal }, { status: 403 });

    // 2. Both caller and receiver must be participants of the conversation,
    //    so a call can't be aimed at an arbitrary profile through someone else's (or no) chat.
    const db = getDb();
    const participants = await db.query.conversationParticipants.findMany({
      where: and(
        eq(conversationParticipants.conversationId, conversationId),
        inArray(conversationParticipants.userId, [profile.id, receiverId]),
        clubLetsIn()
      ),
      columns: { userId: true },
    });
    const ids = new Set(participants.map((p) => p.userId));
    if (!ids.has(profile.id)) {
      return NextResponse.json({ error: "You are not a participant in this conversation." }, { status: 403 });
    }
    if (!ids.has(receiverId)) {
      return NextResponse.json({ error: "That person is not in this conversation." }, { status: 403 });
    }

    // 3. Create call session in DB
    const [newCall] = await db
      .insert(callSessions)
      .values({
        callerId: profile.id,
        receiverId,
        conversationId,
        type,
        context: "chat",
        status: "CALLING",
        callerPeerId,
      })
      .returning();

    // 4. Let the receiver's poll find it without a database query
    await setIncomingCall(receiverId, {
      callId: newCall.id,
      caller: {
        id: profile.id,
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
        username: profile.username,
      },
      type,
      context: "chat",
      conversationId,
      callerPeerId,
      status: "CALLING",
      createdAt: new Date().toISOString(),
    });

    // Track user calling event for behavior recommendations
    await trackUserBehavior({
      userId: profile.id,
      eventType: "CHAT_CALL",
      targetType: "USER",
      targetId: receiverId,
      metadata: { type, context: "chat" },
      weight: 5,
    });

    return NextResponse.json({ success: true, call: newCall });
  } catch (error) {
    console.error("POST /api/calls error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// GET /api/calls — The call ringing for this person right now, or null
export async function GET() {
  try {
    const auth = await requireProfile();
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const signal = await getIncomingCall(profile.id);
    if (signal) return NextResponse.json({ incomingCall: signal });

    // Database fallback, for when Redis is off or missed the write. Rows older
    // than the ring time are calls whose caller left without ending them.
    const call = await getDb().query.callSessions.findFirst({
      where: and(
        eq(callSessions.receiverId, profile.id),
        eq(callSessions.status, "CALLING"),
        gt(callSessions.createdAt, ringCutoff())
      ),
      with: { caller: { columns: { id: true, displayName: true, avatarUrl: true, username: true } } },
      orderBy: [desc(callSessions.createdAt)],
    });

    return NextResponse.json({
      incomingCall: call
        ? {
            callId: call.id,
            caller: call.caller,
            type: call.type,
            context: call.context,
            conversationId: call.conversationId,
            callerPeerId: call.callerPeerId,
            status: call.status,
          }
        : null,
    });
  } catch (error) {
    console.error("GET /api/calls error:", error);
    return NextResponse.json({ incomingCall: null });
  }
}
