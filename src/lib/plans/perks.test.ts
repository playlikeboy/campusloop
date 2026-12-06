import { describe, expect, it } from "vitest";
import { aiChatDailyCap, aiStudyDailyCap, crushLimitsFor, doubledForPlan, storyLifetimeHours } from "./perks";

const now = new Date("2026-12-06T00:00:00Z");
const later = new Date("2027-01-06T00:00:00Z");
const free = { plan: "FREE" };
const plus = { plan: "PLUS", planExpiresAt: later };
const pro = { plan: "PRO", planExpiresAt: later };
const expired = { plan: "PRO", planExpiresAt: new Date("2026-12-01T00:00:00Z") };

describe("perk gates", () => {
  it("2x Loop Points only for events and Play quests on Plus/Pro", () => {
    expect(doubledForPlan(free, "EVENT_REGISTER", 25, now)).toBe(25);
    expect(doubledForPlan(plus, "EVENT_REGISTER", 25, now)).toBe(50);
    expect(doubledForPlan(pro, "PLAY_ACHIEVEMENT", 10, now)).toBe(20);
    expect(doubledForPlan(plus, "CREATE_POST", 5, now)).toBe(5);
    expect(doubledForPlan(plus, "EVENT_REGISTER", -5, now)).toBe(-5);
    expect(doubledForPlan(expired, "EVENT_REGISTER", 25, now)).toBe(25);
  });

  it("Loopy chats: Plus 3x, Pro 10x", () => {
    expect(aiChatDailyCap(free, now)).toBe(40);
    expect(aiChatDailyCap(plus, now)).toBe(120);
    expect(aiChatDailyCap(pro, now)).toBe(400);
    expect(aiChatDailyCap(expired, now)).toBe(40);
  });

  it("stories last 24h / 48h / 72h", () => {
    expect(storyLifetimeHours(free, now)).toBe(24);
    expect(storyLifetimeHours(plus, now)).toBe(48);
    expect(storyLifetimeHours(pro, now)).toBe(72);
  });

  it("Secret Crush: Pro has no weekly cap and 25 slots", () => {
    expect(crushLimitsFor(free, now)).toEqual({ slots: 5, weeklyAttempts: 5 });
    expect(crushLimitsFor(plus, now)).toEqual({ slots: 5, weeklyAttempts: 5 });
    expect(crushLimitsFor(pro, now).slots).toBe(25);
    expect(Number.isFinite(crushLimitsFor(pro, now).weeklyAttempts)).toBe(false);
  });

  it("AI study tools are Pro-only with a daily cap", () => {
    expect(aiStudyDailyCap(free, now)).toBe(0);
    expect(aiStudyDailyCap(plus, now)).toBe(0);
    expect(aiStudyDailyCap(pro, now)).toBe(20);
  });
});
