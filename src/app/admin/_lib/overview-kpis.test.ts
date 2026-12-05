import { describe, expect, it } from "vitest";
import { buildKpis, type MemberStats } from "./overview-queries";

const m: MemberStats = {
  total: 316, totalPrev: 270, newToday: 4, newYesterday: 6, new7: 50, new7Prev: 41, new30: 146, new30Prev: 121,
  newPeriod: 50, newPeriodPrev: 41, dau: 11, wau: 48, mau: 128, onboarded: 316, verified: 73, withCollege: 110,
  invited: 0, pushReach: 3, emailReach: 300,
};
const series = [
  { label: "a", signups: 2, active: 5, posts: 1, confessions: 0, comments: 3, messages: 4 },
  { label: "b", signups: 3, active: 6, posts: 2, confessions: 1, comments: 0, messages: 0 },
];

describe("buildKpis", () => {
  const k = Object.fromEntries(buildKpis(m, series, { signups: 10, active: 0, posts: 0, confessions: 1, comments: 3, messages: 0 }, { cur: 20, prev: 10 }, "7d").map((x) => [x.key, x]));
  it("sums the period and compares with the previous one", () => {
    expect(k.signups.value).toBe(5);
    expect(k.signups.delta).toMatchObject({ abs: -5, direction: "down" });
    expect(k.posts.delta).toMatchObject({ pct: null, direction: "up" });
    expect(k.confessions.delta?.direction).toBe("flat");
    expect(k.acting.delta?.pct).toBe(1);
    expect(k.signups.spark).toEqual([2, 3]);
  });
  it("derives stickiness and coverage shares", () => {
    expect(k.stickiness.display).toBe("9%");
    expect(k.verified.display).toBe("23%");
    expect(k.with_college.display).toBe("35%");
    expect(k.members.delta?.abs).toBe(46);
    expect(k.new_today.delta?.direction).toBe("down");
  });
});
