import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { STUDY_PLAN_KEY } from "./course-templates";
import { DEFAULT_SETTINGS, mulberry32, planNudge, templatesForMode, type UserNudgeStats } from "./engine";
import { isStudyPlanDays, studyPlanTime } from "./study-plan";

const DAY = 86_400_000;
const ist = (clock: string) => new Date(`2026-12-09T${clock}:00+05:30`); // a Wednesday

describe("the time of a study reminder", () => {
  it.each([
    ["18:20", 1, "2026-12-10", 18],
    ["18:20", 2, "2026-12-11", 18],
    ["18:20", 7, "2026-12-16", 18],
    ["06:30", 1, "2026-12-10", 9],
    ["23:40", 1, "2026-12-10", 21],
    // At 1 am "tomorrow" still means the coming evening.
    ["01:00", 1, "2026-12-09", 21],
  ] as const)("picked at %s for %i days on: %s at %i", (clock, days, localDate, hour) => {
    const due = studyPlanTime(ist(clock), days);
    expect(due).toMatchObject({ localDate, hour });
    expect(due.at.toISOString()).toBe(new Date(`${localDate}T${String(hour).padStart(2, "0")}:00:00+05:30`).toISOString());
    expect(due.at.getTime()).toBeGreaterThan(ist(clock).getTime());
  });

  it("accepts only the offered days", () => {
    expect([1, 2, 7].every(isStudyPlanDays)).toBe(true);
    for (const bad of [0, 3, "1", null, undefined, 365]) expect(isStudyPlanDays(bad)).toBe(false);
  });
});

describe("sending a study reminder", () => {
  const now = ist("18:30");
  const member = (overrides: Partial<UserNudgeStats> = {}): UserNudgeStats => ({
    profileId: "m1",
    vars: { first_name: "Riya", course: "DBMS", lecture_num: 4, lecture_title: "Normal forms", course_idle_days: 1 },
    urls: { [STUDY_PLAN_KEY]: "/learn/dbms/lec-4" },
    createdAt: new Date(now.getTime() - 3 * DAY),
    lastSeenAt: new Date(now.getTime() - DAY),
    onboardingCompleted: true,
    verified: false,
    collegeNotPicked: false,
    birthdayToday: false,
    streakAtRisk: false,
    hasPosted: false,
    pushable: false,
    emailable: true,
    remindersEnabled: true,
    history: [],
    ...overrides,
  });
  const send = (stats: UserNudgeStats) =>
    planNudge(stats, {
      now,
      settings: DEFAULT_SETTINGS,
      arms: {},
      rng: mulberry32(1),
      channels: { push: false, email: true },
      onlyTemplate: STUDY_PLAN_KEY,
    });

  it("opens the next lecture, even after another email or the same reminder this week", () => {
    const history = ["day1_course_resume", STUDY_PLAN_KEY].map((templateKey) => ({
      templateKey,
      channel: "email" as const,
      at: new Date(now.getTime() - DAY),
    }));
    const p = send(member({ history }));
    expect(p.ok && p.url).toBe("/learn/dbms/lec-4");
    expect(p.ok && p.rendered.email?.body).toContain("Normal forms");
  });

  it("reaches a member who has not finished onboarding", () => {
    expect(send(member({ onboardingCompleted: false })).ok).toBe(true);
  });

  it("respects an unsubscribe and a finished course", () => {
    expect(send(member({ emailable: false })).ok).toBe(false);
    expect(send(member({ vars: { first_name: "Riya" } })).ok).toBe(false);
  });

  it("is never sent unasked", () => {
    for (const mode of ["all", "new_members"] as const) {
      expect(templatesForMode(mode).some((t) => t.key === STUDY_PLAN_KEY)).toBe(false);
    }
  });
});
