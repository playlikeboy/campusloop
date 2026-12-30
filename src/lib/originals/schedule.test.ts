import { describe, expect, it } from "vitest";
import { decideAccess, EARLY_MS, episodeStates, joinLabel, rhythmLabel, whenLabel } from "./schedule";

const AT = "2027-01-02T21:05:00+05:30";
const ist = (time: string): number => Date.parse(`${time}+05:30`);
const access = (time: string, over: { ready?: boolean; isMember?: boolean } = {}) =>
  decideAccess({ at: AT, ready: true, isMember: false, now: ist(time), ...over });

describe("decideAccess", () => {
  it("lets nobody watch more than a day before", () => {
    expect(access("2027-01-01T21:04:59")).toBe("wait");
    expect(access("2027-01-01T21:04:59", { isMember: true })).toBe("wait");
  });

  it("opens for members exactly a day before, and asks guests to join", () => {
    expect(EARLY_MS).toBe(86_400_000);
    expect(access("2027-01-01T21:05:00", { isMember: true })).toBe("early");
    expect(access("2027-01-01T21:05:00")).toBe("join");
    expect(access("2027-01-02T21:04:59")).toBe("join");
  });

  it("opens for everybody at its time", () => {
    expect(access("2027-01-02T21:05:00")).toBe("open");
    expect(access("2027-01-02T21:05:00", { isMember: true })).toBe("open");
  });

  it("never promises a video that does not exist", () => {
    expect(access("2027-01-02T12:00:00", { ready: false })).toBe("wait");
    expect(access("2027-01-02T12:00:00", { ready: false, isMember: true })).toBe("wait");
    expect(access("2027-01-02T21:05:00", { ready: false })).toBe("late");
  });
});

describe("episodeStates", () => {
  const episodes = [
    { at: "2027-01-01T21:05:00+05:30", ready: true },
    { at: AT, ready: false },
    { at: "2027-01-03T21:05:00+05:30", ready: false },
    { at: "2027-01-04T21:05:00+05:30", ready: false },
  ];

  it("names one next episode", () => {
    expect(episodeStates(episodes, ist("2027-01-02T10:00:00"))).toEqual(["out", "next", "coming", "coming"]);
  });

  it("starts with the first episode as next", () => {
    expect(episodeStates(episodes, ist("2026-12-31T10:00:00"))).toEqual(["next", "coming", "coming", "coming"]);
  });

  it("calls an episode late when its time passed without a video", () => {
    expect(episodeStates(episodes, ist("2027-01-02T21:06:00"))).toEqual(["out", "late", "next", "coming"]);
  });

  it("has no next episode after the season", () => {
    expect(episodeStates(episodes.map((e) => ({ ...e, ready: true })), ist("2027-02-01T00:00:00"))).toEqual(["out", "out", "out", "out"]);
  });
});

describe("labels in India time", () => {
  it("counts days from midnight in India, not from midnight UTC", () => {
    // 00:10 on 2 January in India is still 1 January in UTC.
    expect(whenLabel(AT, ist("2027-01-02T00:10:00"))).toBe("today at 9:05 pm");
    expect(whenLabel(AT, ist("2027-01-01T23:59:00"))).toBe("tomorrow at 9:05 pm");
    expect(whenLabel(AT, ist("2026-12-31T23:59:00"))).toBe("Sat, 2 Jan at 9:05 pm");
  });

  it("says tonight only in the evening and at night", () => {
    expect(joinLabel(ist("2027-01-01T21:06:00"))).toContain("tonight");
    expect(joinLabel(ist("2027-01-02T03:59:00"))).toContain("tonight");
    expect(joinLabel(ist("2027-01-02T04:00:00"))).toContain("today");
    expect(joinLabel(ist("2027-01-02T16:59:00"))).toContain("today");
  });

  it("says every day only when that is true", () => {
    const daily = ["01", "02", "03"].map((d) => ({ at: `2027-01-${d}T18:05:00+05:30`, ready: false }));
    expect(rhythmLabel(daily)).toBe("Every day at 6:05 pm");
    expect(rhythmLabel([daily[0], daily[2]])).toBeNull();
    expect(rhythmLabel([daily[0]])).toBeNull();
  });
});
