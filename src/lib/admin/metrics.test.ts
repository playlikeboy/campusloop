import { describe, expect, it } from "vitest";
import {
  averageRetention,
  bucketFor,
  compact,
  delta,
  formatDelta,
  funnelSteps,
  groupSources,
  parsePeriod,
  ratio,
  retentionMatrix,
  sourceOf,
  stickiness,
} from "./metrics";

describe("delta", () => {
  it("computes absolute and relative change", () => {
    expect(delta(15, 10)).toEqual({ abs: 5, pct: 0.5, direction: "up" });
    expect(delta(5, 10)).toEqual({ abs: -5, pct: -0.5, direction: "down" });
    expect(delta(7, 7)).toEqual({ abs: 0, pct: 0, direction: "flat" });
  });
  it("has no percentage when the previous period was zero", () => {
    expect(delta(4, 0)).toEqual({ abs: 4, pct: null, direction: "up" });
    expect(delta(0, 0).direction).toBe("flat");
  });
  it("treats non-finite input as zero", () => {
    expect(delta(Number.NaN, 3)).toEqual({ abs: -3, pct: -1, direction: "down" });
  });
  it("formats", () => {
    expect(formatDelta(delta(15, 10))).toBe("+50%");
    expect(formatDelta(delta(9, 10))).toBe("−10%");
    expect(formatDelta(delta(4, 0))).toBe("+4 new");
    expect(formatDelta(delta(3, 3))).toBe("no change");
    expect(formatDelta(delta(1001, 1000))).toBe("+<1%");
  });
});

describe("stickiness and ratio", () => {
  it("is DAU / MAU clamped to [0, 1]", () => {
    expect(stickiness(11, 128)).toBeCloseTo(0.0859, 3);
    expect(stickiness(5, 0)).toBe(0);
    expect(stickiness(10, 5)).toBe(1);
    expect(ratio(-1, 10)).toBe(0);
  });
});

describe("funnelSteps", () => {
  const steps = funnelSteps([
    { key: "a", label: "Signed up", count: 100 },
    { key: "b", label: "Onboarded", count: 80 },
    { key: "c", label: "Verified", count: 20 },
    { key: "d", label: "Came back", count: 30 },
  ]);
  it("shares of the top and of the previous step", () => {
    expect(steps[0]).toMatchObject({ ofTop: 1, ofPrev: 1, dropped: 0 });
    expect(steps[1]).toMatchObject({ ofTop: 0.8, ofPrev: 0.8, dropped: 20 });
    expect(steps[2]).toMatchObject({ ofTop: 0.2, ofPrev: 0.25, dropped: 60 });
  });
  it("does not go above 100% or report negative drop for a non-monotonic step", () => {
    expect(steps[3]).toMatchObject({ ofTop: 0.3, ofPrev: 1, dropped: 0 });
  });
  it("handles an empty top", () => {
    const z = funnelSteps([
      { key: "a", label: "x", count: 0 },
      { key: "b", label: "y", count: 0 },
    ]);
    expect(z[0].ofTop).toBe(0);
    expect(z[1].ofTop).toBe(0);
  });
});

describe("retention", () => {
  const rows = retentionMatrix(
    [
      { cohort: "old", size: 10, retained: [5, 2, 1], ageWeeks: 3 },
      { cohort: "mid", size: 20, retained: [4, 0, 0], ageWeeks: 1 },
      { cohort: "new", size: 5, retained: [0, 0, 0], ageWeeks: 0 },
    ],
    3
  );
  it("blanks weeks a cohort has not reached", () => {
    expect(rows[0].rates).toEqual([0.5, 0.2, 0.1]);
    expect(rows[1].rates).toEqual([0.2, null, null]);
    expect(rows[2].rates).toEqual([null, null, null]);
  });
  it("averages by cohort size over eligible cohorts only", () => {
    const avg = averageRetention(rows, 3);
    expect(avg[0]).toBeCloseTo(9 / 30);
    expect(avg[1]).toBeCloseTo(0.2);
    expect(avg[2]).toBeCloseTo(0.1);
  });
  it("is null when no cohort is old enough", () => {
    expect(averageRetention(retentionMatrix([{ cohort: "x", size: 3, retained: [1], ageWeeks: 0 }], 1), 1)).toEqual([null]);
  });
  it("zero-size cohorts give 0, not NaN", () => {
    expect(retentionMatrix([{ cohort: "z", size: 0, retained: [0], ageWeeks: 2 }], 1)[0].rates).toEqual([0]);
  });
});

describe("periods", () => {
  it("parses and falls back", () => {
    expect(parsePeriod("30d")).toBe("30d");
    expect(parsePeriod("1y")).toBe("7d");
    expect(parsePeriod(undefined, "24h")).toBe("24h");
  });
  it("picks a bucket", () => {
    expect(bucketFor("24h")).toBe("hour");
    expect(bucketFor("7d")).toBe("day");
    expect(bucketFor("30d")).toBe("day");
    expect(bucketFor("90d")).toBe("week");
  });
});

describe("acquisition sources", () => {
  it("normalises ref codes", () => {
    expect(sourceOf("utm:ig/social/-/link_in_bio")).toBe("instagram");
    expect(sourceOf("utm:chatgpt.com")).toBe("chatgpt");
    expect(sourceOf("ProductHunt")).toBe("producthunt");
    expect(sourceOf(null)).toBe("direct");
    expect(sourceOf("")).toBe("direct");
  });
  it("groups and folds the tail into other", () => {
    const g = groupSources(
      [
        { ref: "utm:chatgpt.com", n: 10 },
        { ref: "chatgpt.com", n: 5 },
        { ref: "a", n: 3 },
        { ref: "b", n: 2 },
        { ref: "c", n: 1 },
      ],
      2
    );
    expect(g).toEqual([
      { source: "chatgpt", n: 15 },
      { source: "a", n: 3 },
      { source: "other", n: 3 },
    ]);
  });
});

describe("compact", () => {
  it("formats", () => {
    expect(compact(1284)).toBe("1,284");
    expect(compact(12_900)).toBe("12.9K");
    expect(compact(4_200_000)).toBe("4.2M");
  });
});
