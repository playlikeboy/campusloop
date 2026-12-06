import { describe, expect, it } from "vitest";
import { istDayKey, istMonthKey, istWeekKey } from "./period";

describe("IST period keys", () => {
  it("rolls the day at IST midnight, not UTC", () => {
    expect(istDayKey(new Date("2026-12-06T18:29:00Z"))).toBe("2026-12-06");
    expect(istDayKey(new Date("2026-12-06T18:31:00Z"))).toBe("2026-12-07");
    expect(istMonthKey(new Date("2026-12-31T19:00:00Z"))).toBe("2027-01");
  });
  it("uses ISO weeks starting Monday", () => {
    expect(istWeekKey(new Date("2026-12-06T06:00:00Z"))).toBe("2026-W49"); // Sunday
    expect(istWeekKey(new Date("2026-12-07T06:00:00Z"))).toBe("2026-W50"); // Monday
    expect(istWeekKey(new Date("2027-01-01T06:00:00Z"))).toBe("2026-W53");
  });
});
