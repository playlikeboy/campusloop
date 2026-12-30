import {
  activePlan,
  type Currency,
  type PaidPlanId,
  PERIOD_DAYS,
  type PlanHolder,
  type PlanPeriod,
  priceFor,
  TEST_PASS_DAYS,
  TEST_PRICE_INR,
} from "@/lib/plans/catalog";

export type QuoteResult =
  | { ok: true; plan: PaidPlanId; period: PlanPeriod; days: number; amount: number; currency: Currency; isTest: boolean }
  | { ok: false; status: number; error: string; code?: string };

/**
 * What this member pays for this pass, decided entirely server-side.
 * `test` is honoured for admins only: ₹1 for a one-day Plus pass.
 */
export function quote(input: {
  holder: PlanHolder;
  role: string;
  plan: PaidPlanId;
  period: PlanPeriod;
  currency: Currency;
  test: boolean;
  now?: Date;
}): QuoteResult {
  if (input.test) {
    if (input.role !== "ADMIN") return { ok: false, status: 403, error: "Test prices are for admins only." };
    return { ok: true, plan: "PLUS", period: "MONTH", days: TEST_PASS_DAYS, amount: TEST_PRICE_INR, currency: "INR", isTest: true };
  }
  const current = activePlan(input.holder, input.now);
  if (current === "PRO" && input.plan === "PLUS") {
    return {
      ok: false,
      status: 409,
      code: "ALREADY_PRO",
      error: "You're on Pro already, which has every Plus perk. Extend Pro instead.",
    };
  }
  return {
    ok: true,
    plan: input.plan,
    period: input.period,
    days: PERIOD_DAYS[input.period],
    amount: priceFor(input.plan, input.period, input.currency),
    currency: input.currency,
    isTest: false,
  };
}

