import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { toCourseResume } from "./course-stats";
import { COURSE_BACK_TEMPLATE_KEYS } from "@/lib/nudges/course-templates";
import { DEFAULT_SETTINGS, mulberry32, planNudge, templatesForMode, type UserNudgeStats, variantEligible } from "@/lib/nudges/engine";
import { TEMPLATE_BY_KEY } from "@/lib/nudges/templates";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// Wednesday 2026-12-09, 18:00 IST.
const NOW = new Date(Date.parse("2026-12-09T18:00:00+05:30"));

function learner(idleDays: number, overrides: Partial<UserNudgeStats> = {}): UserNudgeStats {
  const url = "/learn/dbms/lec-4";
  return {
    profileId: "l1",
    vars: {
      first_name: "Riya",
      course: "DBMS",
      lecture_num: 4,
      lecture_min: 22,
      lecture_title: "Normal forms",
      course_idle_days: idleDays,
    },
    urls: Object.fromEntries(COURSE_BACK_TEMPLATE_KEYS.map((key) => [key, url])),
    createdAt: new Date(NOW.getTime() - 40 * DAY),
    lastSeenAt: new Date(NOW.getTime() - 2 * DAY),
    onboardingCompleted: true,
    verified: false,
    collegeNotPicked: false,
    birthdayToday: false,
    streakAtRisk: false,
    hasPosted: true,
    pushable: false,
    emailable: true,
    remindersEnabled: true,
    history: [],
    ...overrides,
  };
}

const plan = (stats: UserNudgeStats) =>
  planNudge(stats, {
    now: NOW,
    settings: { ...DEFAULT_SETTINGS, autopilot: false },
    arms: {},
    rng: mulberry32(1),
    channels: { push: true, email: true },
    templates: templatesForMode("new_members"),
  });

describe("reminders about an unfinished course", () => {
  it.each([
    [3, "course_back_3"],
    [6, "course_back_3"],
    [7, "course_back_7"],
    [13, "course_back_7"],
    [14, "course_back_14"],
    [27, "course_back_14"],
  ])("after %i quiet days sends %s and opens the next lecture", (days, key) => {
    const p = plan(learner(days));
    expect(p.ok && p.template.key).toBe(key);
    if (!p.ok) return;
    expect(p.channel).toBe("email");
    expect(p.url).toBe("/learn/dbms/lec-4");
    expect(p.rendered.email?.body).toContain("Normal forms");
    expect(p.rendered.email?.body).not.toMatch(/\{\{(?!first_name|college)/);
  });

  it.each([0, 1, 2, 28, 90])("sends nothing after %i quiet days", (days) => {
    expect(plan(learner(days)).ok).toBe(false);
  });

  it("sends nothing without an unfinished course", () => {
    for (const key of COURSE_BACK_TEMPLATE_KEYS) {
      const t = TEMPLATE_BY_KEY[key];
      expect(t.email, key).toBeDefined();
      for (const v of t.variants) expect(variantEligible(t, v, {}, "email"), `${key}:${v.id}`).toBe(false);
    }
  });

  it("leaves someone who is on the app right now alone", () => {
    expect(plan(learner(4, { lastSeenAt: new Date(NOW.getTime() - HOUR) })).ok).toBe(false);
  });

  it("never sends two emails in one week", () => {
    const history = [{ templateKey: "day1_course_resume", channel: "email" as const, at: new Date(NOW.getTime() - 5 * DAY) }];
    expect(plan(learner(4, { history })).ok).toBe(false);
  });

  it("respects an unsubscribe", () => {
    expect(plan(learner(4, { emailable: false })).ok).toBe(false);
  });
});

describe("toCourseResume", () => {
  const row = { profile_id: "p1", slug: "dbms", lecture_id: "l4", num: 4, title: "DBMS", lecture_title: "Joins", duration_sec: "1290", idle_days: "3.9" };

  it("rounds down the quiet days and builds the lecture link", () => {
    expect(toCourseResume(row)).toEqual({
      profileId: "p1",
      courseTitle: "DBMS",
      lectureNum: 4,
      lectureTitle: "Joins",
      lectureMin: 22,
      idleDays: 3,
      url: "/learn/dbms/l4",
    });
  });

  it("drops rows without a lecture to open", () => {
    expect(toCourseResume({ ...row, lecture_id: null })).toBeNull();
    expect(toCourseResume({ ...row, num: 0 })).toBeNull();
  });
});
