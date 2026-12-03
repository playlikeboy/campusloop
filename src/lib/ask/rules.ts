/**
 * Anonymous "Ask me" links: pure rules shared by the public page, the API
 * route, the owner inbox and tests. No database imports here.
 */

export const ASK_BODY_MAX = 300;
export const ASK_ANSWER_MAX = 500;

/** Per sender (salted IP + user agent hash), across every link. */
export const ASK_SENDER_HOURLY_LIMIT = 10;
/** Per recipient, across every sender. */
export const ASK_RECIPIENT_DAILY_LIMIT = 200;
/** Messages scoring at or above this are stored hidden and never reach the inbox. */
export const ASK_HIDE_RISK = 45;

export const ASK_PROMPTS = [
  { id: "anon", text: "Send me anonymous messages" },
  { id: "ama", text: "Ask me anything" },
  { id: "confess", text: "Confess something to me" },
  { id: "rate", text: "Rate my vibe 1-10" },
] as const;

export type AskPromptId = (typeof ASK_PROMPTS)[number]["id"];
export const DEFAULT_ASK_PROMPT: AskPromptId = "anon";

export function isAskPromptId(value: unknown): value is AskPromptId {
  return typeof value === "string" && ASK_PROMPTS.some((p) => p.id === value);
}

/** The prompt for an id, falling back to the default for unknown ids. */
export function askPrompt(id: string | null | undefined) {
  return ASK_PROMPTS.find((p) => p.id === id) ?? ASK_PROMPTS[0];
}

export type AskValidation = { ok: true; body: string } | { ok: false; error: string };

/** Trims, collapses runs of blank lines and checks length. */
export function validateAskBody(raw: unknown, max = ASK_BODY_MAX): AskValidation {
  if (typeof raw !== "string") return { ok: false, error: "Write a message first." };
  const body = raw
    .replace(/\r\n?/g, "\n")
    .replace(/[​-‍﻿]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (body.length === 0) return { ok: false, error: "Write a message first." };
  if (body.length > max) return { ok: false, error: `Keep it under ${max} characters.` };
  return { ok: true, body };
}

/**
 * Extra checks for one-to-one anonymous messages, on top of the shared
 * runSafetyCheck. Insults that are fine in a debate are bullying when sent
 * anonymously to one person, so they score high enough to be hidden.
 */
const ASK_ABUSE_PATTERNS: { pattern: RegExp; risk: number }[] = [
  { pattern: /\b(?:nobody|no one) (?:likes|loves|wants) you\b/i, risk: 60 },
  { pattern: /\b(?:everyone|everybody) hates you\b/i, risk: 60 },
  { pattern: /\b(?:you(?:'re| are)|ur) (?:so )?(?:ugly|fat|worthless|disgusting|a joke|pathetic)\b/i, risk: 50 },
  { pattern: /\b(?:go die|you should die|just die|kys|kill yourself|end yourself|hang yourself)\b/i, risk: 90 },
  { pattern: /\b(?:slut|whore|randi|chutiya|madarchod|bhenchod|behenchod|bsdk|gandu|harami|kutti|kutta)\b/i, risk: 50 },
  { pattern: /\b(?:nudes?|send pics|sext)\b/i, risk: 60 },
];

export function askAbuseRisk(body: string): number {
  let risk = 0;
  for (const { pattern, risk: r } of ASK_ABUSE_PATTERNS) {
    if (pattern.test(body)) risk += r;
  }
  return Math.min(risk, 100);
}

export type AskModeration = { action: "reject" } | { action: "hide"; riskScore: number } | { action: "deliver"; riskScore: number };

/**
 * Combines the shared safety check with the ask-specific score.
 * Threats are rejected outright; anything risky is stored hidden so the
 * recipient never sees it and the sender is not told (no retry incentive).
 */
export function moderateAskMessage(safety: { blocked: boolean; riskScore: number }, body: string): AskModeration {
  if (safety.blocked) return { action: "reject" };
  const riskScore = Math.min(100, safety.riskScore + askAbuseRisk(body));
  if (riskScore >= ASK_HIDE_RISK) return { action: "hide", riskScore };
  return { action: "deliver", riskScore };
}

export type AskRateDecision = { ok: true } | { ok: false; reason: "sender" | "recipient" };

export function decideAskRateLimit(counts: { senderLastHour: number; recipientLastDay: number }): AskRateDecision {
  if (counts.senderLastHour >= ASK_SENDER_HOURLY_LIMIT) return { ok: false, reason: "sender" };
  if (counts.recipientLastDay >= ASK_RECIPIENT_DAILY_LIMIT) return { ok: false, reason: "recipient" };
  return { ok: true };
}

export const ASK_ORIGIN = "https://campusloop.space";

/** The public link a student shares: campusloop.space/ask/<username>. */
export function askShareUrl(username: string, origin = ASK_ORIGIN): string {
  return `${origin.replace(/\/$/, "")}/ask/${encodeURIComponent(username.toLowerCase())}`;
}

/** Same link without the scheme, for printing on a story image. */
export function askDisplayUrl(username: string, origin = ASK_ORIGIN): string {
  return askShareUrl(username, origin).replace(/^https?:\/\//, "");
}

/** The "Get your own link" button: credits the sharer as the inviter. */
export function askJoinUrl(username: string): string {
  const params = new URLSearchParams({ invite: username.toLowerCase(), returnTo: "/ask/setup" });
  return `/join?${params.toString()}`;
}

/** Feed post text when an owner shares an answer. */
export function askAnswerPostBody(question: string, answer: string): string {
  return `Anonymous question: "${question.trim()}"\n\n${answer.trim()}`;
}
