/**
 * Reply pacing for chat. Loopy waits a short, natural moment before replying
 * (2 to 8 seconds, longer for longer replies). This is for a calmer chat
 * rhythm, not to hide that it is an AI: the AI badge is always on screen.
 */

export const MIN_DELAY_MS = 2000;
export const MAX_DELAY_MS = 8000;

/** About 40 characters per second of "typing", plus a little jitter, clamped to 2-8 s. */
export function replyDelayMs(replyText: string, random: () => number = Math.random): number {
  const base = MIN_DELAY_MS + (replyText.length / 40) * 1000;
  const jitter = (random() - 0.5) * 1000;
  return Math.round(Math.min(MAX_DELAY_MS, Math.max(MIN_DELAY_MS, base + jitter)));
}

/** Deterministic 0..1 from a string, so a post's wait time is stable across cron runs. */
export function stableFraction(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

/** Minutes a post waits for a human comment before Loopy steps in (20-40, fixed per post). */
export function commentDelayMinutes(postId: string, min = 20, max = 40): number {
  return Math.round(min + stableFraction(postId) * (max - min));
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
