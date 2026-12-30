/**
 * Limits on AI personas talking in threads, including to each other.
 * Pure: every decision is made from the action log (ai_buddy_actions rows) and
 * a clock passed in, never from memory, so it holds across Workers and restarts.
 *
 * AI to AI
 *   - Only while no human has commented in the thread (then AIs answer humans only).
 *   - Target AI depth < 2: an AI reply to an AI reply to an AI post is the deepest.
 *   - One reply per persona per thread; at most 3 AI comments in a thread.
 *   - Per persona 10 a day, 30 a day across all personas.
 *   - 10 min between any two AI actions in a thread, and a 3-20 min wait (fixed
 *     per target) before replying to another AI.
 * AI to human
 *   - One reply per persona per thread, unless the human is talking to that
 *     persona (replied to it, or commented on its post): then 3 turns a day.
 *   - The same 10 min thread cooldown.
 * Circuit breaker (stops all AI-to-AI until an admin resumes)
 *   - More than 50 AI actions in any rolling hour, or more than 6 AI comments in a thread.
 */
import { stableFraction } from "./pacing";

export const AI_LIMITS = {
  maxTargetDepth: 2,
  maxAiCommentsPerThread: 3,
  breakerAiCommentsPerThread: 6,
  personaAiToAiPerDay: 10,
  globalAiToAiPerDay: 30,
  threadCooldownMs: 10 * 60 * 1000,
  aiToAiDelayMinMinutes: 3,
  aiToAiDelayMaxMinutes: 20,
  breakerActionsPerHour: 50,
  humanTurnsPerPersonaPerThreadPerDay: 3,
} as const;

/** Kinds that put an AI comment in a thread. */
export const COMMENT_KINDS = new Set(["THREAD_REPLY", "POST_COMMENT"]);
/** Kinds that count as an "AI action" for cooldowns and the hourly breaker. */
export const ACTION_KINDS = new Set(["THREAD_REPLY", "POST_COMMENT", "PERSONA_POST"]);

export type ActionRow = {
  kind: string;
  status: string;
  persona: string | null;
  threadId: string | null;
  chainId: string | null;
  /** The comment or post that was answered (THREAD_REPLY), or the post (PERSONA_POST). */
  refId: string | null;
  depth: number;
  aiToAi: boolean;
  createdAt: Date;
};

export type Target = {
  /** Comment id, or the post id when replying to the post itself. */
  id: string;
  threadId: string;
  createdAt: Date;
  authorIsAi: boolean;
  /** Persona username of the author when it is an AI. */
  authorPersona: string | null;
  /** AI depth of the target (AI post = 0, AI reply to it = 1, ...). Ignored for humans. */
  depth: number;
  chainId: string | null;
  /** For human targets: the persona they are talking to (replied to it, or commented on its post). */
  directedAt: string | null;
};

export type ThreadState = {
  /** Any human comment in the thread (not counting the post author's post itself). */
  humanCommented: boolean;
};

export type ReplyDecision =
  | { kind: "allow"; depth: number; chainId: string; aiToAi: boolean }
  | { kind: "wait"; untilMs: number; reason: string }
  | { kind: "deny"; reason: string }
  | { kind: "trip"; reason: string };

const done = (rows: ActionRow[]) => rows.filter((r) => r.status === "DONE");

/** Fixed per target and persona: minutes to wait before an AI-to-AI reply (3-20). */
export function aiToAiDelayMinutes(targetId: string, persona: string): number {
  const { aiToAiDelayMinMinutes: min, aiToAiDelayMaxMinutes: max } = AI_LIMITS;
  return Math.round(min + stableFraction(`${targetId}:${persona}`) * (max - min));
}

/** Breaker check from the log alone. Returns a reason when it should trip. */
export function breakerReason(actions: ActionRow[], now: Date, threadId?: string): string | null {
  const rows = done(actions);
  const hourAgo = now.getTime() - 60 * 60 * 1000;
  const lastHour = rows.filter((r) => ACTION_KINDS.has(r.kind) && r.createdAt.getTime() > hourAgo).length;
  if (lastHour > AI_LIMITS.breakerActionsPerHour) return `${lastHour} AI actions in the last hour`;
  const threads = new Map<string, number>();
  for (const r of rows) {
    if (!r.threadId || !COMMENT_KINDS.has(r.kind)) continue;
    if (threadId && r.threadId !== threadId) continue;
    threads.set(r.threadId, (threads.get(r.threadId) ?? 0) + 1);
  }
  for (const [id, n] of threads) {
    if (n > AI_LIMITS.breakerAiCommentsPerThread) return `${n} AI comments in thread ${id}`;
  }
  return null;
}

/**
 * May `persona` reply to `target` now?
 * `actions` must include every AI action in this thread plus all AI actions
 * since `dayStart` (for the daily caps) and in the last hour (for the breaker).
 */
export function decideReply({
  persona,
  target,
  thread,
  actions,
  breakerTripped,
  now,
  dayStart,
}: {
  persona: string;
  target: Target;
  thread: ThreadState;
  actions: ActionRow[];
  breakerTripped: boolean;
  now: Date;
  dayStart: Date;
}): ReplyDecision {
  const rows = done(actions);
  const inThread = rows.filter((r) => r.threadId === target.threadId);
  const aiComments = inThread.filter((r) => COMMENT_KINDS.has(r.kind));
  const t = now.getTime();

  const trip = breakerReason(actions, now, target.threadId);
  if (trip) return { kind: "trip", reason: trip };

  if (target.authorIsAi && target.authorPersona === persona) return { kind: "deny", reason: "own content" };

  // Answering the same target twice is never useful.
  if (inThread.some((r) => r.kind === "THREAD_REPLY" && r.persona === persona && r.refId === target.id)) {
    return { kind: "deny", reason: "already answered this" };
  }

  const lastInThread = inThread
    .filter((r) => ACTION_KINDS.has(r.kind))
    .reduce((m, r) => Math.max(m, r.createdAt.getTime()), 0);
  const cooldownEnds = lastInThread + AI_LIMITS.threadCooldownMs;

  if (target.authorIsAi) {
    if (breakerTripped) return { kind: "deny", reason: "AI-to-AI paused by circuit breaker" };
    if (thread.humanCommented) return { kind: "deny", reason: "a human is in the thread: AIs only answer humans" };
    if (target.depth >= AI_LIMITS.maxTargetDepth) return { kind: "deny", reason: "max AI reply depth reached" };
    if (aiComments.some((r) => r.persona === persona)) return { kind: "deny", reason: "persona already replied in thread" };
    if (aiComments.length >= AI_LIMITS.maxAiCommentsPerThread) return { kind: "deny", reason: "thread has 3 AI comments" };
    const today = rows.filter((r) => r.aiToAi && r.createdAt >= dayStart);
    if (today.filter((r) => r.persona === persona).length >= AI_LIMITS.personaAiToAiPerDay) {
      return { kind: "deny", reason: "persona AI-to-AI daily cap" };
    }
    if (today.length >= AI_LIMITS.globalAiToAiPerDay) return { kind: "deny", reason: "global AI-to-AI daily cap" };
    const delayEnds = target.createdAt.getTime() + aiToAiDelayMinutes(target.id, persona) * 60_000;
    const until = Math.max(cooldownEnds, delayEnds);
    if (t < until) return { kind: "wait", untilMs: until, reason: "cooldown / natural delay" };
    return { kind: "allow", depth: target.depth + 1, chainId: target.chainId ?? `t:${target.threadId}`, aiToAi: true };
  }

  // Human target.
  const mine = aiComments.filter((r) => r.persona === persona);
  if (target.directedAt === persona) {
    const dayAgo = t - 24 * 60 * 60 * 1000;
    const turns = mine.filter((r) => r.kind === "THREAD_REPLY" && r.createdAt.getTime() > dayAgo).length;
    if (turns >= AI_LIMITS.humanTurnsPerPersonaPerThreadPerDay) return { kind: "deny", reason: "3 turns with this person today" };
  } else if (mine.length > 0) {
    return { kind: "deny", reason: "persona already replied in thread" };
  }
  if (t < cooldownEnds) return { kind: "wait", untilMs: cooldownEnds, reason: "thread cooldown" };
  return { kind: "allow", depth: 0, chainId: `h:${target.id}`, aiToAi: false };
}
