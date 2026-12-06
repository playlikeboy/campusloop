import { describe, expect, it } from "vitest";
import { computeGrant, daysLeft, expiryAfterRefund } from "./grant";

const DAY = 86_400_000;
const now = new Date("2026-12-06T00:00:00Z");
const inDays = (d: number) => new Date(now.getTime() + d * DAY);

describe("computeGrant", () => {
  it("starts a new pass now", () => {
    const g = computeGrant({ current: { plan: "FREE" }, plan: "PLUS", days: 30, currency: "INR", now });
    expect(g).toMatchObject({ ok: true, plan: "PLUS", kind: "new", creditHours: 0 });
    expect(g.expiresAt.getTime()).toBe(inDays(30).getTime());
  });

  it("treats an expired pass as new", () => {
    const g = computeGrant({ current: { plan: "PRO", planExpiresAt: inDays(-2) }, plan: "PLUS", days: 30, currency: "INR", now });
    expect(g.kind).toBe("new");
    expect(g.expiresAt.getTime()).toBe(inDays(30).getTime());
  });

  it("extends the same plan from the current expiry", () => {
    const g = computeGrant({ current: { plan: "PLUS", planExpiresAt: inDays(10) }, plan: "PLUS", days: 365, currency: "INR", now });
    expect(g).toMatchObject({ plan: "PLUS", kind: "extend" });
    expect(g.expiresAt.getTime()).toBe(inDays(375).getTime());
  });

  it("upgrade Plus -> Pro starts now and credits unused Plus days pro-rata", () => {
    // 15 Plus days left; 15 * 49/149 = 4.93 days = 118 whole hours.
    const g = computeGrant({ current: { plan: "PLUS", planExpiresAt: inDays(15) }, plan: "PRO", days: 30, currency: "INR", now });
    expect(g).toMatchObject({ plan: "PRO", kind: "upgrade", creditHours: 118 });
    expect(g.expiresAt.getTime()).toBe(inDays(30).getTime() + 118 * 3_600_000);
  });

  it("upgrade credit uses the member's currency ratio", () => {
    // 30 days * 2.99/6.99 = 12.83 days = 307 hours.
    const g = computeGrant({ current: { plan: "PLUS", planExpiresAt: inDays(30) }, plan: "PRO", days: 30, currency: "USD", now });
    expect(g.creditHours).toBe(307);
  });

  it("Plus bought while Pro is active converts into extra Pro time", () => {
    const g = computeGrant({ current: { plan: "PRO", planExpiresAt: inDays(5) }, plan: "PLUS", days: 30, currency: "INR", now });
    expect(g).toMatchObject({ plan: "PRO", kind: "convert" });
    expect(g.expiresAt.getTime()).toBe(inDays(5).getTime() + g.creditHours * 3_600_000);
    expect(g.creditHours).toBe(Math.floor((30 * 24 * 49) / 149));
  });
});

describe("daysLeft / expiryAfterRefund", () => {
  it("rounds days left up and is 0 when expired", () => {
    expect(daysLeft(new Date(now.getTime() + 1.2 * DAY), now)).toBe(2);
    expect(daysLeft(inDays(-1), now)).toBe(0);
    expect(daysLeft(null, now)).toBe(0);
  });
  it("takes refunded days off the end, never before now", () => {
    expect(expiryAfterRefund(inDays(40), 30, now)?.getTime()).toBe(inDays(10).getTime());
    expect(expiryAfterRefund(inDays(20), 30, now)).toBeNull();
    expect(expiryAfterRefund(null, 30, now)).toBeNull();
  });
});
