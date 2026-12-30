/**
 * Telegram Loop Points: the reward table, caps and anti-farming checks.
 * Pure, so every rule is unit tested. Points are credited with the existing
 * awardPoints (src/server/social/gamification-server.ts); src/server/telegram/points.ts
 * writes the ledger and applies these rules.
 */

export const TG_REWARDS = {
  /** One time per profile, when the account is linked. */
  tg_link: 50,
  /** One time per profile, when a linked member is in the group. Reversed if they leave within 7 days. */
  tg_group_join: 50,
  /** First message of 20+ characters in the group each day (UTC day). */
  tg_daily_active: 5,
  /** Message in Study Help or Internships & Jobs with 3+ reactions from other members. */
  tg_helpful: 10,
  /** A person who joined through your personal invite link and then linked a CampusLoop account. */
  tg_invite: 25,
} as const;

export type TgRewardReason = keyof typeof TG_REWARDS;
export const TG_GROUP_JOIN_REVERSED = "tg_group_join_reversed";

/** One-time rewards are not counted against the daily caps. */
export const ONE_TIME_REASONS: ReadonlySet<string> = new Set(["tg_link", "tg_group_join"]);

export const TG_DAILY_TOTAL_CAP = 100;
/** Per-reason daily caps, in number of awards. */
export const TG_DAILY_COUNT_CAPS: Partial<Record<TgRewardReason, number>> = {
  tg_daily_active: 1,
  tg_helpful: 3,
  tg_invite: 10,
};

export const TG_HELPFUL_THREADS: ReadonlySet<number> = new Set([8, 9]);
export const TG_HELPFUL_MIN_REACTIONS = 3;
export const TG_MIN_DAILY_MESSAGE_CHARS = 20;
export const TG_GROUP_REVERSAL_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const TG_REACTION_MIN_LINK_AGE_MS = 24 * 60 * 60 * 1000;

export interface DailyUsage {
  /** Points from capped (recurring) Telegram rewards today. */
  totalPoints: number;
  /** Number of awards today per reason. */
  counts: Partial<Record<string, number>>;
}

/**
 * Points to credit now for `reason`, after caps. 0 means nothing.
 * One-time rewards ignore the caps (the ledger's unique index stops repeats).
 */
export function cappedPoints(reason: TgRewardReason, usage: DailyUsage): number {
  const points = TG_REWARDS[reason];
  if (ONE_TIME_REASONS.has(reason)) return points;
  const countCap = TG_DAILY_COUNT_CAPS[reason];
  if (countCap !== undefined && (usage.counts[reason] ?? 0) >= countCap) return 0;
  const room = TG_DAILY_TOTAL_CAP - usage.totalPoints;
  return Math.max(0, Math.min(points, room));
}

const EMOJI = /\p{Extended_Pictographic}|\p{Emoji_Modifier}|‍|️/gu;

/** True when, without emoji and whitespace, little real text is left. */
export function isMostlyEmoji(text: string): boolean {
  const all = text.replace(/\s+/g, "");
  if (!all) return true;
  const withoutEmoji = all.replace(EMOJI, "");
  return withoutEmoji.length < all.length / 2;
}

/** Normalised text used for the repeat check. */
export function normaliseForRepeat(text: string): string {
  return text.toLowerCase().replace(EMOJI, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export type DailyActiveVerdict = "ok" | "too_short" | "emoji" | "repeat" | "no_text";

/**
 * Whether a group message can earn the daily-active reward.
 * `previousNormalised` is the normalised text of the sender's previous message.
 */
export function dailyActiveVerdict(text: string | undefined, previousNormalised: string | null): DailyActiveVerdict {
  if (!text?.trim()) return "no_text";
  if (isMostlyEmoji(text)) return "emoji";
  const normalised = normaliseForRepeat(text);
  if (previousNormalised && normalised === previousNormalised) return "repeat";
  if (text.trim().length < TG_MIN_DAILY_MESSAGE_CHARS) return "too_short";
  return "ok";
}

/** Reversal applies only when the join reward was given less than 7 days ago. */
export function shouldReverseGroupJoin(rewardedAt: Date | null, leftAt: Date): boolean {
  if (!rewardedAt) return false;
  return leftAt.getTime() - rewardedAt.getTime() < TG_GROUP_REVERSAL_WINDOW_MS;
}

/** Reactions that count toward the helpful reward: other members only, author's link at least 24h old. */
export function countsForHelpful(input: {
  reactorId: number;
  authorTelegramId: number;
  authorLinkedAt: Date;
  now?: Date;
}): boolean {
  if (input.reactorId === input.authorTelegramId) return false;
  const now = input.now ?? new Date();
  return now.getTime() - input.authorLinkedAt.getTime() >= TG_REACTION_MIN_LINK_AGE_MS;
}

/** Start of the current UTC day, the window for daily caps. */
export function utcDayStart(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}
