import { describe, expect, it } from "vitest";
import {
  CALL_RING_SECONDS,
  currentCallStatus,
  FINISHED_CALL_STATUSES,
  isFinishedCall,
  ringCutoff,
} from "@/lib/calls/call-rules";

const now = new Date("2026-01-10T10:00:00Z");
const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000);

describe("call rules", () => {
  it("knows which calls are over", () => {
    expect(FINISHED_CALL_STATUSES.every(isFinishedCall)).toBe(true);
    expect(["CALLING", "RINGING", "ACCEPTED", "CONNECTED"].some(isFinishedCall)).toBe(false);
  });

  it("puts the cutoff one ring time ago", () => {
    expect(ringCutoff(now)).toEqual(ago(CALL_RING_SECONDS));
  });

  it("treats an unanswered call as missed after the ring time", () => {
    expect(currentCallStatus({ status: "CALLING", createdAt: ago(CALL_RING_SECONDS - 1) }, now)).toBe(
      "CALLING"
    );
    expect(currentCallStatus({ status: "CALLING", createdAt: ago(CALL_RING_SECONDS) }, now)).toBe("MISSED");
  });

  it("leaves an answered call alone, however long it lasts", () => {
    expect(currentCallStatus({ status: "ACCEPTED", createdAt: ago(7200) }, now)).toBe("ACCEPTED");
  });
});
