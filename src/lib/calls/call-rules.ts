/** How long a call rings. The receiver's Redis key expires after the same time. */
export const CALL_RING_SECONDS = 45;

/** Statuses from which a call never comes back. */
export const FINISHED_CALL_STATUSES = ["DECLINED", "MISSED", "BUSY", "FAILED", "CANCELLED", "ENDED"] as const;

export type FinishedCallStatus = (typeof FINISHED_CALL_STATUSES)[number];

export function isFinishedCall(status: string): boolean {
  return (FINISHED_CALL_STATUSES as readonly string[]).includes(status);
}

/** Calls created at or before this moment have stopped ringing. */
export function ringCutoff(now = new Date()): Date {
  return new Date(now.getTime() - CALL_RING_SECONDS * 1000);
}

/**
 * The status to show people. A caller who closed the browser never ends the
 * call, so its row says CALLING for ever; after the ring time it was missed.
 */
export function currentCallStatus(call: { status: string; createdAt: Date }, now = new Date()): string {
  return call.status === "CALLING" && call.createdAt <= ringCutoff(now) ? "MISSED" : call.status;
}
