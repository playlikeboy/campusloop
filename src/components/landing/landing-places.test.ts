import { describe, expect, it } from "vitest";
import { deckSeat, homePlaceIndex, placeTime, STORY_PLACES } from "./landing-places";
import { STORY_MOMENTS } from "./landing-story-moments";

const AT = new Date("2026-12-28T13:05:00Z");
const cityFor = (timeZone?: string) => STORY_PLACES[homePlaceIndex(timeZone, AT)].city;

describe("homePlaceIndex", () => {
  it.each([
    ["Asia/Kolkata", "Pune"],
    ["Asia/Calcutta", "Pune"],
    ["Asia/Karachi", "Pune"],
    ["Asia/Dubai", "Pune"],
    ["Asia/Manila", "Manila"],
    ["Asia/Tokyo", "Manila"],
    ["Australia/Sydney", "Manila"],
    ["Africa/Nairobi", "Lagos"],
    ["Europe/Berlin", "Manchester"],
    ["America/Sao_Paulo", "Austin"],
    ["US/Pacific", "Austin"],
  ])("opens %s on %s", (timeZone, city) => {
    expect(cityFor(timeZone)).toBe(city);
  });

  it("falls back to the first place for a missing or unknown zone", () => {
    expect(homePlaceIndex(undefined, AT)).toBe(0);
    expect(homePlaceIndex("UTC", AT)).toBe(0);
    expect(homePlaceIndex("Asia/Atlantis", AT)).toBe(0);
  });
});

describe("placeTime", () => {
  it("shows the city's own clock, not the visitor's", () => {
    expect(placeTime("Asia/Kolkata", AT, "en-GB")).toBe("18:35");
    expect(placeTime("Africa/Lagos", AT, "en-GB")).toBe("14:05");
  });
});

describe("deckSeat", () => {
  it("puts the open card in the middle and the next one to its right", () => {
    expect([0, 1, 2, 3, 4].map((i) => deckSeat(i, 0, 5))).toEqual([0, 1, 2, -2, -1]);
    expect([0, 1, 2, 3, 4].map((i) => deckSeat(i, 3, 5))).toEqual([2, -2, -1, 0, 1]);
  });
});

describe("STORY_MOMENTS", () => {
  it("has one moment per place, in the same order", () => {
    expect(STORY_MOMENTS.map((moment) => moment.place)).toEqual(STORY_PLACES.map((place) => place.id));
  });
});
