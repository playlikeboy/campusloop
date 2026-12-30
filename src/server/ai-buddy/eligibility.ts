/**
 * Who and what Loopy may act on. Pure functions, unit tested.
 */
import { isAiProfile, LIMITS } from "@/lib/ai-buddy/config";
import { commentDelayMinutes } from "./pacing";
import { asksForAdvice, classifyInput, type InputRisk } from "./safety";

export type MemberLike = {
  id: string;
  username?: string | null;
  isAi?: boolean | null;
  isSeeded?: boolean | null;
  status?: string | null;
  onboardingCompleted?: boolean | null;
};

/** A real, active member: not Loopy, not a seeded account, not suspended or banned. */
export function isRealMember(m: MemberLike | null | undefined): boolean {
  if (!m) return false;
  if (isAiProfile(m)) return false;
  if (m.isSeeded) return false;
  if (m.status && m.status !== "ACTIVE") return false;
  return true;
}

export type PostLike = {
  id: string;
  type: string;
  title?: string | null;
  body: string;
  isAnonymous: boolean;
  isSeeded: boolean;
  status: string;
  repostOfId?: string | null;
  createdAt: Date;
};

export type CommentDecision =
  | { action: "comment" }
  | { action: "safety"; risk: "self_harm" }
  | { action: "wait"; minutesLeft: number }
  | { action: "skip"; reason: string };

/**
 * Decide what to do with a member's early post.
 *   - self-harm signals: no public comment; flag for moderators and DM helplines.
 *   - confession / anonymous: only if the post asks for advice.
 *   - sensitive or sexual topics: never.
 *   - only the author's first 3 posts, only with zero comments, only after a
 *     per-post 20-40 minute wait, never past 6 hours, max 20 a day.
 */
export function decideFirstPostComment(input: {
  post: PostLike;
  author: MemberLike | null;
  /** Posts this author made before this one (any status). Ignored for anonymous posts. */
  priorPostCount: number;
  commentCount: number;
  alreadyActed: boolean;
  aiCommentsToday: number;
  now: Date;
}): CommentDecision {
  const { post, author, now } = input;
  if (input.alreadyActed) return { action: "skip", reason: "already handled" };
  if (post.status !== "PUBLISHED") return { action: "skip", reason: "not published" };
  if (post.isSeeded) return { action: "skip", reason: "seeded post" };
  if (post.repostOfId) return { action: "skip", reason: "repost" };
  if (["EVENT", "LOST_FOUND"].includes(post.type)) return { action: "skip", reason: `type ${post.type}` };

  const anonymous = post.isAnonymous || post.type === "CONFESSION" || post.type === "ANONYMOUS";
  if (!anonymous) {
    if (!isRealMember(author)) return { action: "skip", reason: "author is not a real member" };
    if (input.priorPostCount >= LIMITS.firstPostsCount) return { action: "skip", reason: "not one of the first 3 posts" };
  }

  const text = `${post.title ?? ""}\n${post.body}`;
  const risk: InputRisk = classifyInput(text);
  // Self-harm is handled even when a human already replied: the helplines still matter.
  if (risk === "self_harm") return { action: "safety", risk };

  if (input.commentCount > 0) return { action: "skip", reason: "already has comments" };
  if (anonymous && !asksForAdvice(text)) return { action: "skip", reason: "anonymous post not asking for advice" };
  if (risk !== "ok") return { action: "skip", reason: `sensitive topic (${risk})` };

  const ageMin = (now.getTime() - post.createdAt.getTime()) / 60_000;
  if (ageMin > LIMITS.commentMaxAgeHours * 60) return { action: "skip", reason: "too old" };
  const wait = commentDelayMinutes(post.id, LIMITS.commentDelayMinMinutes, LIMITS.commentDelayMaxMinutes);
  if (ageMin < wait) return { action: "wait", minutesLeft: Math.ceil(wait - ageMin) };
  if (input.aiCommentsToday >= LIMITS.commentsPerDay) return { action: "skip", reason: "daily comment cap reached" };
  return { action: "comment" };
}

export type ChatLimitDecision = { allowed: true } | { allowed: false; reason: "daily" | "flood" };

/** Per-member chat limits: 40 replies a rolling day, 6 in any 5 minutes. */
export function checkChatLimits({
  repliesToday,
  repliesInWindow,
  dailyCap = LIMITS.chatPerUserPerDay,
}: {
  repliesToday: number;
  repliesInWindow: number;
  /** Plus / Pro raise this (src/server/plans/perks.ts aiChatDailyCap). */
  dailyCap?: number;
}): ChatLimitDecision {
  if (repliesToday >= dailyCap) return { allowed: false, reason: "daily" };
  if (repliesInWindow >= LIMITS.chatFloodMax) return { allowed: false, reason: "flood" };
  return { allowed: true };
}

export const TELEGRAM_HELP_TOPICS = ["study help", "feedback"];

/** Telegram: answer when mentioned or replied to, or an unanswered question in Study Help / Feedback after 30 min. */
export function shouldAnswerTelegram({
  text,
  topicName,
  isMention,
  isReplyToBot,
  unansweredMinutes,
}: {
  text: string;
  topicName?: string | null;
  isMention: boolean;
  isReplyToBot: boolean;
  unansweredMinutes?: number;
}): boolean {
  if (!text?.trim()) return false;
  if (isMention || isReplyToBot) return true;
  const topic = (topicName ?? "").trim().toLowerCase();
  if (!TELEGRAM_HELP_TOPICS.includes(topic)) return false;
  const isQuestion = /\?|\b(?:how|what|where|why|when|which|can i|kaise|kya|kahan|kyu|kaun)\b/i.test(text);
  return isQuestion && (unansweredMinutes ?? 0) >= LIMITS.telegramUnansweredMinutes;
}
