import { CALL_RING_SECONDS } from "@/features/calls/lib/call-rules";
import { getRedis } from "@/server/platform/redis";

/**
 * The call ringing for one person, kept in Redis so the poll in the chat section
 * is cheap. Every function here gives up quietly: `call_sessions` is the source
 * of truth and GET /api/calls falls back to it.
 */
const incomingKey = (receiverId: string) => `user:${receiverId}:incoming_call`;

interface IncomingCallSignal {
  callId: string;
  [field: string]: unknown;
}

export async function setIncomingCall(receiverId: string, signal: IncomingCallSignal): Promise<void> {
  try {
    await getRedis()?.set(incomingKey(receiverId), JSON.stringify(signal), { ex: CALL_RING_SECONDS });
  } catch (error) {
    console.warn("[calls] Could not store the incoming call in Redis:", error);
  }
}

export async function getIncomingCall(receiverId: string): Promise<IncomingCallSignal | null> {
  try {
    const raw = await getRedis()?.get<IncomingCallSignal | string>(incomingKey(receiverId));
    if (!raw) return null;
    return typeof raw === "string" ? (JSON.parse(raw) as IncomingCallSignal) : raw;
  } catch (error) {
    console.warn("[calls] Could not read the incoming call from Redis:", error);
    return null;
  }
}

/** Stops the ringing for this call only: a newer call to the same person keeps its key. */
export async function clearIncomingCall(receiverId: string, callId: string): Promise<void> {
  const current = await getIncomingCall(receiverId);
  if (current?.callId !== callId) return;
  try {
    await getRedis()?.del(incomingKey(receiverId));
  } catch (error) {
    console.warn("[calls] Could not clear the incoming call in Redis:", error);
  }
}
