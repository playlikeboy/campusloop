import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildAuditRow, diffState, redact, summariseChange } from "./audit-core";
import { SlidingWindowLimiter } from "./rate-limit";

describe("redact", () => {
  it("removes secrets at any depth and trims long strings", () => {
    const out = redact({ token: "abc", nested: { password: "x", ok: 1, p256dh: "k" }, long: "a".repeat(600), at: new Date("2026-01-01T00:00:00Z") });
    expect(out).toEqual({
      token: "[redacted]",
      nested: { password: "[redacted]", ok: 1, p256dh: "[redacted]" },
      long: `${"a".repeat(500)}…`,
      at: "2026-01-01T00:00:00.000Z",
    });
  });
});

describe("diffState", () => {
  it("keeps only changed keys", () => {
    expect(diffState({ status: "ACTIVE", points: 10, role: "STUDENT" }, { status: "BANNED", points: 10, role: "STUDENT" })).toEqual({
      before: { status: "ACTIVE" },
      after: { status: "BANNED" },
    });
  });
  it("keeps one-sided keys and null sides", () => {
    expect(diffState({ a: 1 }, { b: 2 })).toEqual({ before: { a: 1 }, after: { b: 2 } });
    expect(diffState(null, { sent: true })).toEqual({ before: null, after: { sent: true } });
  });
});

describe("buildAuditRow", () => {
  it("builds a row with a trimmed reason and label", () => {
    const row = buildAuditRow(
      { id: "admin1", username: "boss" },
      { action: "USER_BAN", targetType: "USER", targetId: "u1", targetLabel: "x".repeat(200), before: { status: "ACTIVE" }, after: { status: "BANNED" }, reason: "  spam  " }
    );
    expect(row).toMatchObject({ adminId: "admin1", adminUsername: "boss", action: "USER_BAN", targetId: "u1", reason: "spam", before: { status: "ACTIVE" }, after: { status: "BANNED" } });
    expect(row.targetLabel?.length).toBe(140);
  });
  it("refuses an entry with no admin", () => {
    expect(() => buildAuditRow({ id: "" }, { action: "USER_BAN", targetType: "USER" })).toThrow();
  });
  it("empty reason becomes null", () => {
    expect(buildAuditRow({ id: "a" }, { action: "USER_NOTIFY", targetType: "USER", reason: "   " }).reason).toBeNull();
  });
});

describe("summariseChange", () => {
  it("reads as a one-liner", () => {
    expect(summariseChange({ status: "ACTIVE" }, { status: "BANNED", until: null })).toBe("status: ACTIVE → BANNED · until: none → none");
  });
});

describe("recordAdminAction", () => {
  const values = vi.fn();
  const db = { insert: vi.fn(() => ({ values })) };
  beforeEach(() => {
    values.mockReset();
    db.insert.mockClear();
  });
  it("inserts one row with an id", async () => {
    values.mockResolvedValue(undefined);
    const { recordAdminAction } = await import("./audit");
    // biome-ignore lint/suspicious/noExplicitAny: minimal db stand-in
    await recordAdminAction(db as any, { id: "a1", username: "boss" }, { action: "USER_VERIFY", targetType: "USER", targetId: "u1", before: { v: false }, after: { v: true } });
    expect(db.insert).toHaveBeenCalledTimes(1);
    const row = values.mock.calls[0][0];
    expect(row).toMatchObject({ adminId: "a1", action: "USER_VERIFY", targetId: "u1", before: { v: false }, after: { v: true } });
    expect(typeof row.id).toBe("string");
  }, 30_000);
  it("never throws when the insert fails", async () => {
    values.mockRejectedValue(new Error("db down"));
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const { recordAdminAction } = await import("./audit");
    // biome-ignore lint/suspicious/noExplicitAny: minimal db stand-in
    await expect(recordAdminAction(db as any, { id: "a1" }, { action: "USER_BAN", targetType: "USER", targetId: "u1" })).resolves.toBeUndefined();
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});

describe("SlidingWindowLimiter", () => {
  it("allows up to the limit per window, then recovers", () => {
    let t = 0;
    const l = new SlidingWindowLimiter(() => t);
    for (let i = 0; i < 3; i++) expect(l.hit("a", 3, 1000).ok).toBe(true);
    const blocked = l.hit("a", 3, 1000);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterMs).toBe(1000);
    expect(l.hit("b", 3, 1000).ok).toBe(true);
    t = 1001;
    expect(l.hit("a", 3, 1000).ok).toBe(true);
  });
});
