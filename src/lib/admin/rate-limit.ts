/**
 * Sliding-window limiter for destructive admin actions (bans, deletes, bulk
 * moderation, exports). Per admin and per bucket, held in the Worker isolate:
 * it stops a runaway script or a stuck double-click loop, not a determined
 * attacker (they would already hold an admin session).
 */

export const ADMIN_LIMITS = {
  /** Bans, suspensions, deletes, role changes, points. */
  destructive: { limit: 30, windowMs: 60_000 },
  /** One bulk moderation call can touch up to 50 items. */
  bulk: { limit: 10, windowMs: 60_000 },
  /** CSV exports. */
  export: { limit: 5, windowMs: 10 * 60_000 },
  /** One-off notifications and emails to a member. */
  message: { limit: 20, windowMs: 60 * 60_000 },
} as const;
export type AdminLimitBucket = keyof typeof ADMIN_LIMITS;

export class SlidingWindowLimiter {
  private hits = new Map<string, number[]>();

  constructor(private now: () => number = Date.now) {}

  /** Records a hit and returns whether it is allowed. */
  hit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfterMs: number } {
    const t = this.now();
    const recent = (this.hits.get(key) ?? []).filter((x) => t - x < windowMs);
    if (recent.length >= limit) {
      this.hits.set(key, recent);
      return { ok: false, retryAfterMs: windowMs - (t - recent[0]) };
    }
    recent.push(t);
    this.hits.set(key, recent);
    if (this.hits.size > 1000) {
      const oldest = this.hits.keys().next().value;
      if (oldest !== undefined) this.hits.delete(oldest);
    }
    return { ok: true, retryAfterMs: 0 };
  }
}

const shared = new SlidingWindowLimiter();

/** Throws a readable error when the admin has used up the bucket. */
export function assertAdminRateLimit(adminId: string, bucket: AdminLimitBucket): void {
  const { limit, windowMs } = ADMIN_LIMITS[bucket];
  const r = shared.hit(`${adminId}:${bucket}`, limit, windowMs);
  if (!r.ok) {
    const s = Math.ceil(r.retryAfterMs / 1000);
    throw new Error(`Too many ${bucket} actions. Try again in ${s < 60 ? `${s}s` : `${Math.ceil(s / 60)} min`}.`);
  }
}
