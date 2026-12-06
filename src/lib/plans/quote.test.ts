import { describe, expect, it } from "vitest";
import { quote } from "./quote";

const now = new Date("2026-12-06T00:00:00Z");
const later = new Date("2027-01-06T00:00:00Z");

describe("quote (server-side amount)", () => {
  it("prices from the catalog in the member's currency", () => {
    expect(quote({ holder: {}, role: "STUDENT", plan: "PRO", period: "YEAR", currency: "INR", test: false, now })).toMatchObject({
      ok: true,
      amount: 119900,
      currency: "INR",
      days: 365,
    });
    expect(quote({ holder: {}, role: "STUDENT", plan: "PLUS", period: "MONTH", currency: "USD", test: false, now })).toMatchObject({
      ok: true,
      amount: 299,
      currency: "USD",
      days: 30,
    });
  });

  it("refuses Plus while Pro is active", () => {
    const q = quote({ holder: { plan: "PRO", planExpiresAt: later }, role: "STUDENT", plan: "PLUS", period: "MONTH", currency: "INR", test: false, now });
    expect(q).toMatchObject({ ok: false, status: 409, code: "ALREADY_PRO" });
  });

  it("allows the ₹1 test pass for admins only", () => {
    expect(quote({ holder: {}, role: "STUDENT", plan: "PRO", period: "YEAR", currency: "USD", test: true, now })).toMatchObject({
      ok: false,
      status: 403,
    });
    expect(quote({ holder: {}, role: "ADMIN", plan: "PRO", period: "YEAR", currency: "USD", test: true, now })).toEqual({
      ok: true,
      plan: "PLUS",
      period: "MONTH",
      days: 1,
      amount: 100,
      currency: "INR",
      isTest: true,
    });
  });
});
