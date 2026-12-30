import { redirect } from "next/navigation";
import { activePlan, type Currency, formatPrice, hasPerk, isPaidPlan, PLAN_LABEL } from "@/lib/plans/catalog";
import { daysLeft } from "@/server/plans/grant";
import { getPlanHolder, listPurchases } from "@/server/plans/server";
import { privateMetadata } from "@/lib/seo";
import { getCachedAuthUser, getCachedBareProfile } from "@/server/platform/server-cache";
import { PlanSettingsClient, type ReceiptRow } from "@/features/settings/components/plan-settings-client";

export const dynamic = "force-dynamic";
export const metadata = privateMetadata("Your plan");

function dateLabel(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return new Date(value).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

const STATUS_LABEL: Record<string, string> = {
  PAID: "Paid",
  FAILED: "Failed",
  REFUNDED: "Refunded",
};

export default async function PlanSettingsPage() {
  const user = await getCachedAuthUser().catch(() => null);
  if (!user) redirect("/sign-in?returnTo=/settings/plan");
  const profile = await getCachedBareProfile(user.id);
  if (!profile) redirect("/onboarding");

  // Read straight from the database so a pass bought a second ago shows up.
  const [holder, purchases] = await Promise.all([
    getPlanHolder(profile.id),
    listPurchases(profile.id).catch(() => []),
  ]);
  const now = new Date();
  const plan = activePlan(holder, now);
  const lapsed = plan === "FREE" && isPaidPlan(holder?.plan) && Boolean(holder?.planExpiresAt);

  const receipts: ReceiptRow[] = purchases.map((p) => ({
    id: p.id,
    date: dateLabel(p.createdAt) ?? "",
    plan: isPaidPlan(p.plan) ? PLAN_LABEL[p.plan] : p.plan,
    period: p.isTest ? "1-day test" : p.period === "YEAR" ? "365 days" : "30 days",
    amount: formatPrice(p.amount, p.currency as Currency),
    status: STATUS_LABEL[p.status] ?? p.status,
  }));

  return (
    <PlanSettingsClient
      plan={plan}
      planLabel={PLAN_LABEL[plan]}
      expiresLabel={plan === "FREE" ? null : dateLabel(holder?.planExpiresAt)}
      lapsedLabel={lapsed ? dateLabel(holder?.planExpiresAt) : null}
      daysLeft={plan === "FREE" ? 0 : daysLeft(holder?.planExpiresAt, now)}
      canTheme={hasPerk(holder, "profile_themes", now)}
      theme={holder?.profileTheme ?? null}
      receipts={receipts}
    />
  );
}
