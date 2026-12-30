import { describe, expect, it } from "vitest";
import { CLOCK_PLACES, doingAt, placeTime } from "./landing-places";

const AT = new Date("2026-12-28T13:05:00Z");

describe("placeTime", () => {
  it("shows the city's own clock, not the visitor's", () => {
    expect(placeTime("Asia/Kolkata", AT, "en-GB")).toBe("18:35");
    expect(placeTime("Africa/Lagos", AT, "en-GB")).toBe("14:05");
  });

  it("knows every city on the page", () => {
    for (const { timeZone } of CLOCK_PLACES) expect(() => placeTime(timeZone, AT)).not.toThrow();
  });
});

describe("doingAt", () => {
  it.each([
    ["2026-12-28T00:10:00Z", "should be asleep"],
    ["2026-12-28T05:00:00Z", "pretending to wake up"],
    ["2026-12-28T12:00:00Z", "at lunch"],
    ["2026-12-28T23:59:00Z", "starting the assignment"],
  ])("reads the local hour at %s", (at, doing) => {
    expect(doingAt("UTC", new Date(at))).toBe(doing);
  });

  it("uses the city's hour, so one moment differs around the world", () => {
    expect(doingAt("Asia/Manila", AT)).toBe("out somewhere");
    expect(doingAt("America/Chicago", AT)).toBe("pretending to wake up");
  });
});
