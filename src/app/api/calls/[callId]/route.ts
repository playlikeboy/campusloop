import { and, eq, gt, notInArray, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { callSessions } from "@/server/db/schema";
import { isBlockedEitherWay } from "@/server/social/blocks";
import { currentCallStatus, FINISHED_CALL_STATUSES, ringCutoff } from "@/features/calls/lib/call-rules";
import { requireProfile } from "@/server/auth/require-profile";
import { clearIncomingCall } from "@/app/api/calls/_incoming";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ callId: string }>;
}

const MAX_PEER_ID_LENGTH = 100;
const MAX_REASON_LENGTH = 40;

const callOver = () => NextResponse.json({ error: "This call has already ended." }, { status: 409 });

/** Only the two people in the call can see or change it. Everyone else gets a 404. */
const isInCall = (callId: string, profileId: string) =>
  and(
    eq(callSessions.id, callId),
    or(eq(callSessions.callerId, profileId), eq(callSessions.receiverId, profileId))
  );

export async function GET(_req: Request, { params }: RouteParams) {
  try {
    const auth = await requireProfile();
    if (!auth.ok) return auth.response;

    const { callId } = await params;
    const call = await getDb().query.callSessions.findFirst({
      where: isInCall(callId, auth.profile.id),
      with: {
        caller: { columns: { id: true, displayName: true, avatarUrl: true, username: true } },
        receiver: { columns: { id: true, displayName: true, avatarUrl: true, username: true } },
      },
    });
    if (!call) return NextResponse.json({ error: "Call not found" }, { status: 404 });

    return NextResponse.json({ call: { ...call, status: currentCallStatus(call) } });
  } catch (error) {
    console.error("GET /api/calls/[callId] error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// POST /api/calls/[callId] — Accept, Decline, or End a Call
export async function POST(req: Request, { params }: RouteParams) {
  try {
    const auth = await requireProfile();
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const { callId } = await params;
    const db = getDb();
    const call = await db.query.callSessions.findFirst({ where: isInCall(callId, profile.id) });
    if (!call) return NextResponse.json({ error: "Call not found" }, { status: 404 });

    const body = (await req.json().catch(() => ({}))) as {
      action?: unknown;
      receiverPeerId?: unknown;
      reason?: unknown;
    };
    const isReceiver = call.receiverId === profile.id;

    if (body.action === "ACCEPT") {
      if (!isReceiver) {
        return NextResponse.json({ error: "Only the person being called can answer." }, { status: 403 });
      }
      const { receiverPeerId } = body;
      if (
        typeof receiverPeerId !== "string" ||
        !receiverPeerId ||
        receiverPeerId.length > MAX_PEER_ID_LENGTH
      ) {
        return NextResponse.json({ error: "receiverPeerId is required" }, { status: 400 });
      }
      if (await isBlockedEitherWay(call.callerId, call.receiverId)) return callOver();

      // The conditions sit in the update itself, so a hang-up or an answer on
      // another device in the same moment cannot be overwritten.
      const [updated] = await db
        .update(callSessions)
        .set({ status: "ACCEPTED", acceptedAt: new Date(), receiverPeerId })
        .where(
          and(
            eq(callSessions.id, callId),
            eq(callSessions.status, "CALLING"),
            gt(callSessions.createdAt, ringCutoff())
          )
        )
        .returning();
      await clearIncomingCall(call.receiverId, callId);
      return updated ? NextResponse.json({ success: true, call: updated }) : callOver();
    }

    if (body.action === "DECLINE" || body.action === "END") {
      if (body.action === "DECLINE" && !isReceiver) {
        return NextResponse.json({ error: "Only the person being called can decline." }, { status: 403 });
      }
      const reason = typeof body.reason === "string" ? body.reason.slice(0, MAX_REASON_LENGTH) : null;
      const wasMissed = body.action === "END" && reason === "MISSED" && call.status === "CALLING";
      const status = body.action === "DECLINE" ? "DECLINED" : wasMissed ? "MISSED" : "ENDED";

      // The first ending wins: both sides report the end of the same call.
      const [updated] = await db
        .update(callSessions)
        .set({ status, endedReason: reason || status, endedAt: new Date() })
        .where(and(eq(callSessions.id, callId), notInArray(callSessions.status, [...FINISHED_CALL_STATUSES])))
        .returning();
      await clearIncomingCall(call.receiverId, callId);
      return NextResponse.json({ success: true, call: updated ?? call });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error) {
    console.error("POST /api/calls/[callId] error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
