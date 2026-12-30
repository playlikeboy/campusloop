/**
 * Perk gates as pure functions of a profile's plan fields, so every gate is
 * unit-tested and callers never re-implement the plan check.
 */
import {
  activePlan,
  AI_CHAT_DAILY,
  AI_STUDY_DAILY,
  CRUSH_LIMITS,
  hasPerk,
  type PlanHolder,
  STORY_HOURS,
} from "@/lib/plans/catalog";

/** awardPoints reasons that count as events and Play quests for the 2x perk. */
export const DOUBLE_LP_REASONS = new Set(["EVENT_REGISTER", "EVENT_CHECKIN", "PLAY_ACHIEVEMENT"]);

export function doubledForPlan(holder: PlanHolder | null | undefined, reason: string, amount: number, now?: Date): number {
  if (amount <= 0 || !DOUBLE_LP_REASONS.has(reason)) return amount;
  return hasPerk(holder, "double_lp", now) ? amount * 2 : amount;
}

export function aiChatDailyCap(holder: PlanHolder | null | undefined, now?: Date): number {
  return AI_CHAT_DAILY[activePlan(holder, now)];
}

export function storyLifetimeHours(holder: PlanHolder | null | undefined, now?: Date): number {
  return STORY_HOURS[activePlan(holder, now)];
}

export function crushLimitsFor(holder: PlanHolder | null | undefined, now?: Date) {
  return CRUSH_LIMITS[activePlan(holder, now)];
}

export function aiStudyDailyCap(holder: PlanHolder | null | undefined, now?: Date): number {
  return hasPerk(holder, "ai_study_tools", now) ? AI_STUDY_DAILY[activePlan(holder, now)] : 0;
}
