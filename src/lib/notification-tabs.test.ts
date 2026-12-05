import { describe, expect, it } from "vitest";
import {
  decodeNotificationCursor,
  encodeNotificationCursor,
  notificationTabTypes,
  parseNotificationLimit,
} from "./notification-tabs";

describe("notificationTabTypes", () => {
  it("puts anonymous twins under their base tab", () => {
    expect(notificationTabTypes("replies")).toContain("ANON_REPLY");
    expect(notificationTabTypes("replies")).toContain("ANON_COMMENT");
    expect(notificationTabTypes("mentions")).toEqual(["MENTION", "ANON_MENTION"]);
  });
  it("does not filter by type for all and verified", () => {
    expect(notificationTabTypes("all")).toBeNull();
    expect(notificationTabTypes("verified")).toBeNull();
    expect(notificationTabTypes(null)).toBeNull();
  });
});

describe("notification cursor", () => {
  it("round-trips time and id", () => {
    const createdAt = new Date("2026-12-01T10:00:00.123Z");
    const raw = encodeNotificationCursor({ createdAt, id: "abc_def" });
    expect(decodeNotificationCursor(raw)).toEqual({ createdAt, id: "abc_def" });
  });
  it("rejects junk", () => {
    expect(decodeNotificationCursor("nope")).toBeNull();
    expect(decodeNotificationCursor("notadate_id")).toBeNull();
    expect(decodeNotificationCursor(null)).toBeNull();
  });
});

describe("parseNotificationLimit", () => {
  it("defaults to 60 and clamps to 1..100", () => {
    expect(parseNotificationLimit(null)).toBe(60);
    expect(parseNotificationLimit("0")).toBe(1);
    expect(parseNotificationLimit("500")).toBe(100);
    expect(parseNotificationLimit("25")).toBe(25);
  });
});
