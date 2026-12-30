import { describe, expect, it } from "vitest";
import {
  autopilotMode,
  DEFAULT_SETTINGS,
  mulberry32,
  type NudgeSettings,
  planNudge,
  templateBlocker,
  templatesForMode,
  type UserNudgeStats,
  variantEligible,
} from "@/lib/nudges/engine";
import { normalizeSettings } from "@/lib/nudges/engine";
import { parseNewMemberAutopilot } from "./settings";
import { ALWAYS_ON_TEMPLATE_KEYS, NEW_MEMBER_TEMPLATE_KEYS, TEMPLATE_BY_KEY } from "@/lib/nudges/templates";

const HOUR = 3_600_000;
// Wednesday 2026-12-09, 18:00 IST.
const NOW = new Date(Date.parse("2026-12-09T18:00:00+05:30"));

function member(ageHours: number, overrides: Partial<UserNudgeStats> = {}, vars: UserNudgeStats["vars"] = {}): UserNudgeStats {
  return {
    profileId: "n1",
    vars: { first_name: "Riya", college: "BIT Mesra", ...vars },
    createdAt: new Date(NOW.getTime() - ageHours * HOUR),
    lastSeenAt: new Date(NOW.getTime() - (ageHours - 2) * HOUR),
    onboardingCompleted: true,
    verified: false,
    collegeNotPicked: false,
    birthdayToday: false,
    streakAtRisk: false,
    hasPosted: false,
    pushable: true,
    emailable: true,
    remindersEnabled: true,
    history: [],
    ...overrides,
  };
}

const settings: NudgeSettings = { ...DEFAULT_SETTINGS, autopilot: false };
const plan = (s: UserNudgeStats, channels = { push: true, email: true }) =>
  planNudge(s, { now: NOW, settings, arms: {}, rng: mulberry32(1), channels, templates: templatesForMode("new_members") });

describe("new-member templates", () => {
  it("are all known, have email copy and need a real count", () => {
    for (const key of NEW_MEMBER_TEMPLATE_KEYS) {
      const t = TEMPLATE_BY_KEY[key];
      expect(t, key).toBeDefined();
      expect(t.email, key).toBeDefined();
      expect(t.requires?.length, key).toBeGreaterThan(0);
      // With every count at 0 no variant may go out on any channel.
      for (const v of t.variants) {
        expect(variantEligible(t, v, {}, "push"), `${key}:${v.id}`).toBe(false);
        expect(variantEligible(t, v, {}, "email"), `${key}:${v.id}`).toBe(false);
      }
    }
  });

  it("day1_course_resume names the lecture and opens it", () => {
    const s = member(24, { urls: { day1_course_resume: "/learn/cs50x/lec-3" } }, { lecture_num: 3, course: "CS50x" });
    const p = plan(s);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.template.key).toBe("day1_course_resume");
    expect(`${p.rendered.title} ${p.rendered.body}`).toMatch(/[Ll]ecture 3/);
    expect(`${p.rendered.title} ${p.rendered.body}`).toContain("CS50x");
    expect(p.url).toBe("/learn/cs50x/lec-3");
  });

  it("day1_course_resume only between 18 and 48 hours", () => {
    const t = TEMPLATE_BY_KEY.day1_course_resume;
    const vars = { lecture_num: 2, course: "DSA" };
    expect(templateBlocker(t, member(10, {}, vars), NOW)).toBe("condition");
    expect(templateBlocker(t, member(30, {}, vars), NOW)).toBeNull();
    expect(templateBlocker(t, member(50, {}, vars), NOW)).toBe("condition");
  });

  it("leaves members who are on the app right now alone", () => {
    const t = TEMPLATE_BY_KEY.day1_course_resume;
    const s = member(30, { lastSeenAt: new Date(NOW.getTime() - 1 * HOUR) }, { lecture_num: 2 });
    expect(templateBlocker(t, s, NOW)).toBe("condition");
  });

  it("day1_replies needs real replies", () => {
    const t = TEMPLATE_BY_KEY.day1_replies;
    expect(templateBlocker(t, member(20), NOW)).toBe("zero_count");
    const p = plan(member(20, {}, { replies: 2 }));
    expect(p.ok && p.template.key).toBe("day1_replies");
    if (p.ok) expect(`${p.rendered.title} ${p.rendered.body}`).toMatch(/2 (new )?replies/);
  });

  it("day2_classmates skips the placeholder campus", () => {
    const t = TEMPLATE_BY_KEY.day2_classmates;
    expect(templateBlocker(t, member(48, {}, { classmates_new: 4 }), NOW)).toBeNull();
    expect(templateBlocker(t, member(48, { collegeNotPicked: true }, { classmates_new: 4 }), NOW)).toBe("condition");
    expect(templateBlocker(t, member(20, {}, { classmates_new: 4 }), NOW)).toBe("condition");
  });

  it("qa_answered uses the question's course", () => {
    const p = plan(member(40, {}, { qa_answers: 1, qa_course: "Calculus", course: "CS50x" }));
    expect(p.ok && p.template.key).toBe("qa_answered");
    if (p.ok) expect(`${p.rendered.title} ${p.rendered.body}`).toContain("Calculus");
  });

  it("falls back to email when not pushable, and respects unsubscribe", () => {
    const vars = { replies: 1 };
    const email = plan(member(20, { pushable: false }, vars));
    expect(email.ok && email.channel).toBe("email");
    const none = plan(member(20, { pushable: false, emailable: false }, vars));
    expect(none.ok).toBe(false);
  });

  it("keeps the per-student caps", () => {
    const s = member(20, { history: [{ templateKey: "x", channel: "push", at: new Date(NOW.getTime() - HOUR) }], emailable: false }, { replies: 1 });
    expect(plan(s).ok).toBe(false);
  });

  it("ignores an unsafe per-student URL", () => {
    const s = member(24, { urls: { day1_course_resume: "//evil.example" } }, { lecture_num: 1, course: "X" });
    const p = plan(s);
    expect(p.ok && p.url).toBe(TEMPLATE_BY_KEY.day1_course_resume.url);
  });
});

describe("new-member autopilot mode", () => {
  it("runs only the always-on templates while the main autopilot is off", () => {
    expect(autopilotMode({ autopilot: false, newMemberAutopilot: true }, false)).toBe("new_members");
    expect(autopilotMode({ autopilot: false, newMemberAutopilot: false }, false)).toBeNull();
    expect(autopilotMode({ autopilot: true, newMemberAutopilot: false }, false)).toBe("all");
    expect(autopilotMode({ autopilot: false, newMemberAutopilot: false }, true)).toBe("all");
    expect(templatesForMode("new_members").map((t) => t.key).sort()).toEqual([...ALWAYS_ON_TEMPLATE_KEYS].sort());
  });

  it("is on by default and off only when set to off", () => {
    expect(parseNewMemberAutopilot(undefined)).toBe(true);
    expect(parseNewMemberAutopilot("on")).toBe(true);
    expect(parseNewMemberAutopilot("off")).toBe(false);
  });

  it("stored settings keep the new templates switchable", () => {
    expect(normalizeSettings({ disabledTemplates: ["day1_replies"] }).disabledTemplates).toEqual(["day1_replies"]);
  });
});
