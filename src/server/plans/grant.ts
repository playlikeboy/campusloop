import { activePlan, type Currency, type PaidPlanId, PLAN_PRICES, type PlanHolder } from "@/lib/plans/catalog";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export interface GrantInput {
  current: PlanHolder;
  plan: PaidPlanId;
  days: number;
  currency: Currency;
  now: Date;
}

export type GrantResult = {
      ok: true;
      plan: PaidPlanId;
      startsAt: Date;
      expiresAt: Date;
      /** Extra time credited from an unused Plus pass on upgrade, in whole hours. */
      creditHours: number;
      kind: "new" | "extend" | "upgrade" | "convert";
    };

/**
 * Where a purchased pass lands.
 *
 * - No active pass: starts now.
 * - Same plan still active: extends from the current expiry.
 * - Plus active, buying Pro: Pro starts now; the unused Plus time is converted
 *   to Pro time at the ratio of their monthly prices (₹49 / ₹149) and added on.
 * - Pro active, buying Plus: the order route refuses this, but if it slips
 *   through (two tabs), the Plus time is converted to Pro time at the same
 *   price ratio and added to the Pro pass, so nothing paid is lost.
 */
export function computeGrant({ current, plan, days, currency, now }: GrantInput): GrantResult {
  const active = activePlan(current, now);
  const passMs = days * DAY_MS;

  if (active === "FREE") {
    return { ok: true, plan, startsAt: now, expiresAt: new Date(now.getTime() + passMs), creditHours: 0, kind: "new" };
  }

  const currentExpiry = new Date(current.planExpiresAt as Date | string);

  if (active === plan) {
    return {
      ok: true,
      plan,
      startsAt: now,
      expiresAt: new Date(currentExpiry.getTime() + passMs),
      creditHours: 0,
      kind: "extend",
    };
  }

  if (active === "PLUS" && plan === "PRO") {
    const remainingMs = Math.max(0, currentExpiry.getTime() - now.getTime());
    const ratio = PLAN_PRICES.PLUS.MONTH[currency] / PLAN_PRICES.PRO.MONTH[currency];
    const creditHours = Math.floor((remainingMs * ratio) / HOUR_MS);
    return {
      ok: true,
      plan,
      startsAt: now,
      expiresAt: new Date(now.getTime() + passMs + creditHours * HOUR_MS),
      creditHours,
      kind: "upgrade",
    };
  }

  // Pro active, Plus bought: convert the Plus time into Pro time.
  const ratio = PLAN_PRICES.PLUS.MONTH[currency] / PLAN_PRICES.PRO.MONTH[currency];
  const creditHours = Math.floor((passMs * ratio) / HOUR_MS);
  return {
    ok: true,
    plan: "PRO",
    startsAt: now,
    expiresAt: new Date(currentExpiry.getTime() + creditHours * HOUR_MS),
    creditHours,
    kind: "convert",
  };
}

/** Whole days left on a pass, rounded up; 0 when expired. */
export function daysLeft(expiresAt: Date | string | null | undefined, now: Date = new Date()): number {
  if (!expiresAt) return 0;
  const ms = new Date(expiresAt).getTime() - now.getTime();
  return ms > 0 ? Math.ceil(ms / DAY_MS) : 0;
}

/**
 * Pass end after a refund of `days`: the refunded time comes off the end,
 * never earlier than now. Returns null when nothing is left (back to Free).
 */
export function expiryAfterRefund(
  currentExpiry: Date | string | null | undefined,
  days: number,
  now: Date = new Date()
): Date | null {
  if (!currentExpiry) return null;
  const next = new Date(currentExpiry).getTime() - days * DAY_MS;
  return next > now.getTime() ? new Date(next) : null;
}
