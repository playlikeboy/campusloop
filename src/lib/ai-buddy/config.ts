/**
 * Loopy: CampusLoop's openly labelled AI buddy. Constants shared by the
 * server code, the admin page, the tests and the AI badge.
 *
 * Nothing here touches the network or the database.
 */

export const AI_BUDDY_USERNAME = "loopy";
export const AI_BUDDY_DISPLAY_NAME = "Loopy";
export const AI_BUDDY_BIO =
  "I'm CampusLoop's AI buddy, not a student. I help new members find their way around, answer how-do-I questions and point you to real people on campus. Ask me anything about the app.";
export const AI_BUDDY_HEADLINE = "CampusLoop's AI buddy";

/** USD per million tokens for claude-haiku-5-5, the optional Anthropic provider (prompts under 100K tokens). */
export const AI_BUDDY_PRICING = {
  input: 0.1,
  output: 0.5,
  cacheWrite: 0.125,
  cacheRead: 0.01,
} as const;

export const DEFAULT_DAILY_BUDGET_USD = 2;

export const LIMITS = {
  /** Chat replies one member can get per rolling 24 hours. */
  chatPerUserPerDay: 40,
  /** Short-term flood limit: replies per member in the window below. */
  chatFloodMax: 6,
  chatFloodWindowMs: 5 * 60 * 1000,
  /** Past messages sent as context. */
  chatContextMessages: 12,
  /** AI comments across the whole app per IST day. */
  commentsPerDay: 20,
  /** Only a member's first N posts can get a comment. */
  firstPostsCount: 3,
  /**
   * A post waits this long (picked per post) with no comment before Loopy
   * comments. At least 45 min, so classmates pinged by the newcomer-help
   * sweep (20+ min) get the first reply.
   */
  commentDelayMinMinutes: 45,
  commentDelayMaxMinutes: 60,
  /** Posts older than this are never commented on (cron missed it, too late to be natural). */
  commentMaxAgeHours: 6,
  /** Welcome DMs go to members who finished onboarding in this window. */
  welcomeWindowHours: 48,
  /** Telegram: answer an unanswered question in Study Help / Feedback after this long. */
  telegramUnansweredMinutes: 30,
  telegramPerDay: 60,
} as const;

export type BuddyActionKind =
  | "WELCOME"
  | "POST_COMMENT"
  | "CHAT_REPLY"
  | "TELEGRAM_REPLY"
  | "SAFETY_DM"
  | "PERSONA_POST"
  | "THREAD_REPLY"
  | "BREAKER"
  | "ADMIN_TEST";

/** Usernames of CampusLoop's AI personas (see personas.ts). Reserved: no member can hold them. */
export const AI_PERSONA_USERNAMES = ["loopy", "byte", "scout", "chai", "dot"] as const;

/**
 * True for any CampusLoop AI persona (profile flagged is_ai). The username
 * check covers payloads that don't carry isAi, so the AI badge never goes missing.
 */
export function isAiProfile(user: { isAi?: boolean | null; username?: string | null } | null | undefined): boolean {
  if (!user) return false;
  if (user.isAi === true) return true;
  return (
    typeof user.username === "string" &&
    (AI_PERSONA_USERNAMES as readonly string[]).includes(user.username.toLowerCase())
  );
}
