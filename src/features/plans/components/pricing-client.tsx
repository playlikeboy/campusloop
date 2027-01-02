"use client";

import { Check, CircleAlert, PartyPopper } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ReadColumn } from "@/features/marketing/components/page-hero";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { SegmentedControl } from "@/ui/segmented-control";
import { buyPass } from "@/features/plans/lib/razorpay-checkout";
import {
  type Currency,
  formatPrice,
  type PaidPlanId,
  type Perk,
  PERK_COPY,
  PLAN_LABEL,
  PLAN_PERKS,
  PLAN_RANK,
  type PlanId,
  type PlanPeriod,
  priceFor,
  yearlySavingPercent,
} from "@/lib/plans/catalog";
import { cn } from "@/lib/utils";

type BuyState =
  | { kind: "idle" }
  | { kind: "loading"; plan: PaidPlanId; test?: boolean }
  | { kind: "paid"; plan: string; expiresAt: string | null }
  | { kind: "failed"; message: string; plan: PaidPlanId; test?: boolean };

const PRO_ONLY: Perk[] = [...PLAN_PERKS.PRO].filter((p) => !PLAN_PERKS.PLUS.has(p));

const TAGLINE: Record<PlanId, string> = {
  FREE: "the whole campus, no cap.",
  PLUS: "the glow-up. flair, themes, double LP.",
  PRO: "for people who post like it's their job.",
};

const FREE_PERKS = [
  "campus feed, confessions, polls",
  "events, chat and Campus Match",
  "courses, notes and Play",
  "Loopy, your AI buddy (40 chats a day)",
];

function expiryLabel(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function PricingClient({
  currency,
  currentPlan,
  signedIn,
  isAdmin,
}: {
  currency: Currency;
  currentPlan: PlanId;
  signedIn: boolean;
  isAdmin: boolean;
}) {
  const [period, setPeriod] = useState<PlanPeriod>("MONTH");
  const [state, setState] = useState<BuyState>({ kind: "idle" });
  const bestSaving = Math.max(yearlySavingPercent("PLUS", currency), yearlySavingPercent("PRO", currency));

  async function buy(plan: PaidPlanId, test = false) {
    setState({ kind: "loading", plan, test });
    const result = await buyPass({ plan, period, test }).catch(() => ({
      status: "failed" as const,
      message: "Couldn't open checkout. Check your connection and try again.",
    }));
    if (result.status === "paid") setState({ kind: "paid", plan: result.plan, expiresAt: result.expiresAt });
    else if (result.status === "dismissed") setState({ kind: "idle" });
    else setState({ kind: "failed", message: result.message, plan, test });
  }

  const busy = state.kind === "loading";

  return (
    <ReadColumn className="max-w-6xl">
      <header className="mx-auto max-w-2xl text-center">
        <p className="text-sm font-semibold text-brand-text">pricing</p>
        <h1 className="mt-2 text-balance text-4xl text-fg sm:text-5xl">free forever. extras if you want &rsquo;em.</h1>
        <p className="mt-4 text-pretty text-lg text-fg-muted">
          CampusLoop stays free. Plus and Pro are <strong className="text-fg">one-time passes</strong>: pay once,
          it runs for 30 or 365 days, then it just ends. never auto-renews, no card saved.
        </p>
      </header>

      <div className="mt-8 flex flex-col items-center gap-2">
        <SegmentedControl<PlanPeriod>
          aria-label="Pass length"
          value={period}
          onChange={setPeriod}
          options={[
            { value: "MONTH", label: "30 days" },
            { value: "YEAR", label: "365 days" },
          ]}
        />
        <p className="text-sm text-fg-muted">
          {period === "YEAR" ? `nice. that's up to ${bestSaving}% off vs paying monthly.` : `go yearly and save up to ${bestSaving}%.`}
        </p>
      </div>

      {state.kind === "paid" && (
        <div role="status" className="mx-auto mt-8 flex max-w-xl items-start gap-3 rounded-lg border border-brand-subtle-border bg-brand-subtle p-4">
          <PartyPopper className="mt-0.5 size-5 shrink-0 text-brand-text" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-semibold text-fg">
              you&rsquo;re on {PLAN_LABEL[state.plan as PlanId] ?? "Plus"} now.
            </p>
            <p className="text-sm text-fg-muted">
              {expiryLabel(state.expiresAt) ? `your pass runs till ${expiryLabel(state.expiresAt)}. ` : ""}
              receipt&rsquo;s in your inbox.{" "}
              <Link href="/settings/plan" className="font-semibold text-brand-text underline-offset-4 hover:underline">
                see your plan
              </Link>
            </p>
          </div>
        </div>
      )}

      {state.kind === "failed" && (
        <div role="alert" className="mx-auto mt-8 flex max-w-xl items-start gap-3 rounded-lg border border-border bg-danger-subtle p-4">
          <CircleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-fg">that didn&rsquo;t go through.</p>
            <p className="text-sm text-fg-muted">{state.message} if money left your account, it&rsquo;s either confirming or comes back in 5 to 7 days.</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => buy(state.plan, state.test)}>
            Try again
          </Button>
        </div>
      )}

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {(["FREE", "PLUS", "PRO"] as const).map((plan) => {
          const paid = plan !== "FREE";
          const price = paid ? priceFor(plan, period, currency) : 0;
          const saving = paid ? yearlySavingPercent(plan, currency) : 0;
          const isCurrent = currentPlan === plan;
          const lowerThanCurrent = paid && PLAN_RANK[plan] < PLAN_RANK[currentPlan];
          const featured = plan === "PRO";
          return (
            <section
              key={plan}
              aria-labelledby={`plan-${plan}`}
              className={cn(
                "flex flex-col rounded-xl border bg-surface p-5",
                featured ? "border-brand shadow-md" : "border-border"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 id={`plan-${plan}`} className="text-xl text-fg">
                  {PLAN_LABEL[plan]}
                </h2>
                {isCurrent ? (
                  <Badge variant="success">you&rsquo;re here</Badge>
                ) : featured ? (
                  <Badge variant="brand">most perks</Badge>
                ) : null}
              </div>
              <p className="mt-1 text-sm text-fg-muted">{TAGLINE[plan]}</p>

              <div className="mt-4 flex items-baseline gap-1.5">
                <span className="text-4xl font-semibold tabular-nums text-fg">
                  {paid ? formatPrice(price, currency) : formatPrice(0, currency)}
                </span>
                <span className="text-sm text-fg-muted">{paid ? (period === "YEAR" ? "/ 365 days" : "/ 30 days") : "forever"}</span>
              </div>
              <p className="mt-1 min-h-5 text-xs text-fg-subtle">
                {paid ? (period === "YEAR" ? `one payment, saves ${saving}%` : "one payment, no renewal") : "no card, no catch"}
              </p>

              <div className="mt-4">
                {!paid ? (
                  signedIn ? (
                    <Button variant="outline" className="w-full" disabled>
                      {isCurrent ? "your current plan" : "included"}
                    </Button>
                  ) : (
                    <Button asChild variant="outline" className="w-full">
                      <Link href="/sign-up">join free</Link>
                    </Button>
                  )
                ) : !signedIn ? (
                  <Button asChild variant={featured ? "primary" : "outline"} className="w-full">
                    <Link href="/sign-in?returnTo=/pricing">sign in to get {PLAN_LABEL[plan]}</Link>
                  </Button>
                ) : lowerThanCurrent ? (
                  <Button variant="outline" className="w-full" disabled>
                    Pro already has this
                  </Button>
                ) : (
                  <Button
                    variant={featured ? "primary" : "outline"}
                    className="w-full"
                    onClick={() => buy(plan)}
                    disabled={busy}
                    aria-busy={busy && state.plan === plan && !state.test}
                  >
                    {busy && state.plan === plan && !state.test
                      ? "opening checkout..."
                      : isCurrent
                        ? `add ${period === "YEAR" ? "365" : "30"} more days`
                        : currentPlan === "PLUS" && plan === "PRO"
                          ? "upgrade to Pro"
                          : `get ${PLAN_LABEL[plan]}`}
                  </Button>
                )}
                {lowerThanCurrent && (
                  <p className="mt-2 text-xs text-fg-subtle">you&rsquo;re on Pro, which already has every Plus perk.</p>
                )}
                {currentPlan === "PLUS" && plan === "PRO" && (
                  <p className="mt-2 text-xs text-fg-subtle">your leftover Plus days turn into bonus Pro days.</p>
                )}
              </div>

              <ul className="mt-5 space-y-2.5 text-sm">
                {plan === "PRO" && <li className="font-semibold text-fg">everything in Plus, and:</li>}
                {(plan === "FREE"
                  ? FREE_PERKS.map((t) => ({ title: t, blurb: "" }))
                  : (plan === "PLUS" ? [...PLAN_PERKS.PLUS] : PRO_ONLY).map((p) => PERK_COPY[p])
                ).map((item) => (
                  <li key={item.title} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-brand-text" aria-hidden="true" />
                    <span>
                      <span className="font-medium text-fg">{item.title}</span>
                      {item.blurb && <span className="block text-fg-muted">{item.blurb}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {isAdmin && signedIn && (
        <div className="mx-auto mt-6 flex max-w-xl flex-wrap items-center justify-center gap-2 rounded-lg border border-dashed border-border-strong p-3 text-sm text-fg-muted">
          <span>admin only: real ₹1 charge for a 1-day Plus pass, to test the full flow.</span>
          <Button size="xs" variant="outline" onClick={() => buy("PLUS", true)} disabled={busy}>
            {busy && state.kind === "loading" && state.test ? "opening..." : "₹1 test pass"}
          </Button>
        </div>
      )}

      <section aria-labelledby="pricing-faq" className="mx-auto mt-12 max-w-2xl">
        <h2 id="pricing-faq" className="text-2xl text-fg">
          quick answers
        </h2>
        <dl className="mt-4 divide-y divide-border rounded-lg border border-border bg-surface">
          {[
            ["does it renew?", "nope. it's a one-time pass. when it ends you're back on Free, nothing charged, nothing to cancel."],
            ["what if i buy again early?", "the new days stack on top of what you have left. zero days wasted."],
            [
              "can i go from Plus to Pro?",
              "yep. Pro starts right away and your unused Plus time turns into bonus Pro days, worked out by price.",
            ],
            [
              "rupees or dollars?",
              "₹ if your college is in India (or we can't tell and you're in India), $ everywhere else. the price you see is the price you pay.",
            ],
            ["who handles the payment?", "Razorpay. we never see or store your card or UPI details."],
          ].map(([q, a]) => (
            <div key={q} className="p-4">
              <dt className="font-semibold text-fg">{q}</dt>
              <dd className="mt-1 text-sm text-fg-muted">{a}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-sm text-fg-muted">
          the fine print:{" "}
          <Link href="/refunds" className="font-semibold text-brand-text underline-offset-4 hover:underline">
            refunds and cancellations
          </Link>{" "}
          and{" "}
          <Link href="/terms#pricing" className="font-semibold text-brand-text underline-offset-4 hover:underline">
            terms for plans
          </Link>
          .
        </p>
      </section>
    </ReadColumn>
  );
}
