import { describe, expect, it } from "vitest";
import {
  activePlan,
  decideCurrency,
  formatPrice,
  hasPerk,
  PLAN_PERKS,
  planForPerk,
  priceFor,
  yearlySavingPercent,
} from "./catalog";

const now = new Date("2026-12-06T10:00:00Z");
const future = new Date("2026-12-20T10:00:00Z");
const past = new Date("2026-12-01T10:00:00Z");

describe("plan prices", () => {
  it("matches the published price list in paise / cents", () => {
    expect(priceFor("PLUS", "MONTH", "INR")).toBe(4900);
    expect(priceFor("PLUS", "YEAR", "INR")).toBe(39900);
    expect(priceFor("PRO", "MONTH", "INR")).toBe(14900);
    expect(priceFor("PRO", "YEAR", "INR")).toBe(119900);
    expect(priceFor("PLUS", "MONTH", "USD")).toBe(299);
    expect(priceFor("PLUS", "YEAR", "USD")).toBe(2400);
    expect(priceFor("PRO", "MONTH", "USD")).toBe(699);
    expect(priceFor("PRO", "YEAR", "USD")).toBe(5900);
  });

  it("formats rupees and dollars", () => {
    expect(formatPrice(4900, "INR")).toBe("₹49");
    expect(formatPrice(119900, "INR")).toBe("₹1,199");
    expect(formatPrice(299, "USD")).toBe("$2.99");
    expect(formatPrice(2400, "USD")).toBe("$24");
  });

  it("yearly is cheaper than twelve months", () => {
    for (const plan of ["PLUS", "PRO"] as const) {
      for (const cur of ["INR", "USD"] as const) expect(yearlySavingPercent(plan, cur)).toBeGreaterThan(20);
    }
  });
});

describe("decideCurrency", () => {
  it("uses the college country first", () => {
    expect(decideCurrency({ collegeCountry: "IN", ipCountry: "US" })).toBe("INR");
    expect(decideCurrency({ collegeCountry: "us", ipCountry: "IN" })).toBe("USD");
  });
  it("falls back to CF-IPCountry when the college is unknown", () => {
    expect(decideCurrency({ collegeCountry: null, ipCountry: "IN" })).toBe("INR");
    expect(decideCurrency({ collegeCountry: "", ipCountry: "GB" })).toBe("USD");
    expect(decideCurrency({})).toBe("USD");
  });
});

describe("activePlan / hasPerk", () => {
  it("is FREE without a plan, with an expired pass, or a junk value", () => {
    expect(activePlan(null, now)).toBe("FREE");
    expect(activePlan({ plan: "PLUS", planExpiresAt: past }, now)).toBe("FREE");
    expect(activePlan({ plan: "GOLD", planExpiresAt: future }, now)).toBe("FREE");
    expect(activePlan({ plan: "PRO", planExpiresAt: null }, now)).toBe("FREE");
  });
  it("is the stored plan while the pass runs", () => {
    expect(activePlan({ plan: "PLUS", planExpiresAt: future }, now)).toBe("PLUS");
    expect(activePlan({ plan: "PRO", planExpiresAt: future.toISOString() }, now)).toBe("PRO");
  });
  it("Pro has every Plus perk, Free has none", () => {
    for (const perk of PLAN_PERKS.PLUS) expect(PLAN_PERKS.PRO.has(perk)).toBe(true);
    expect(PLAN_PERKS.FREE.size).toBe(0);
  });
  it("gates each perk by plan", () => {
    const plus = { plan: "PLUS", planExpiresAt: future };
    const pro = { plan: "PRO", planExpiresAt: future };
    expect(hasPerk(plus, "flair", now)).toBe(true);
    expect(hasPerk(plus, "post_boost", now)).toBe(false);
    expect(hasPerk(pro, "post_boost", now)).toBe(true);
    expect(hasPerk({ plan: "PRO", planExpiresAt: past }, "flair", now)).toBe(false);
    expect(planForPerk("double_lp")).toBe("PLUS");
    expect(planForPerk("profile_insights")).toBe("PRO");
  });
});
