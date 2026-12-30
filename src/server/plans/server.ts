import "server-only";

import { and, eq, gt, isNotNull, isNull, lte, ne, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { runInBackground } from "@/server/platform/background";
import { planPerkEvents, planPurchases, userProfiles } from "@/server/db/schema";
import { buildPlanReceiptEmail } from "@/lib/email/email-templates";
import { sendEmail } from "@/server/platform/email";
import { addStreakFreeze } from "@/server/growth/engagement-prefs";
import { createNotification } from "@/server/notifications/notifications";
import { invalidateProfileCache } from "@/server/platform/server-cache";
import {
  activePlan,
  type Currency,
  formatPrice,
  isPaidPlan,
  type Perk,
  PLAN_FREEZE_HOLD_MAX,
  PLAN_LABEL,
  PLAN_MONTHLY_FREEZES,
  PLAN_PERKS,
  type PlanHolder,
  type PlanId,
} from "@/lib/plans/catalog";
import { computeGrant, expiryAfterRefund } from "./grant";
import { istDayKey, istMonthKey } from "./period";

/** Plan fields for one profile. */
export async function getPlanHolder(profileId: string): Promise<(PlanHolder & { profileTheme: string | null }) | null> {
  const row = await getDb().query.userProfiles.findFirst({
    where: eq(userProfiles.id, profileId),
    columns: { plan: true, planExpiresAt: true, profileTheme: true },
  });
  return row ?? null;
}

/** The plan in force for a profile right now. FREE on any error. */
export async function getPlan(profileId: string, now: Date = new Date()): Promise<PlanId> {
  try {
    return activePlan(await getPlanHolder(profileId), now);
  } catch (error) {
    console.error("[plans] getPlan failed:", error);
    return "FREE";
  }
}

export async function profileHasPerk(profileId: string, perk: Perk): Promise<boolean> {
  return PLAN_PERKS[await getPlan(profileId)].has(perk);
}

/** Records a perk use once per (perk, period, ref). True when this call recorded it. */
export async function claimPerkUse(profileId: string, perk: string, periodKey: string, refId = ""): Promise<boolean> {
  const rows = await getDb()
    .insert(planPerkEvents)
    .values({ profileId, perk, periodKey, refId })
    .onConflictDoNothing()
    .returning({ id: planPerkEvents.id });
  return rows.length > 0;
}

export async function releasePerkUse(profileId: string, perk: string, periodKey: string, refId = ""): Promise<void> {
  await getDb()
    .delete(planPerkEvents)
    .where(
      and(
        eq(planPerkEvents.profileId, profileId),
        eq(planPerkEvents.perk, perk),
        eq(planPerkEvents.periodKey, periodKey),
        eq(planPerkEvents.refId, refId)
      )
    );
}

export async function countPerkUses(profileId: string, perk: string, periodKey: string): Promise<number> {
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(planPerkEvents)
    .where(and(eq(planPerkEvents.profileId, profileId), eq(planPerkEvents.perk, perk), eq(planPerkEvents.periodKey, periodKey)));
  return row?.n ?? 0;
}

/** Up to 2 streak freezes, once per calendar month (IST), held up to PLAN_FREEZE_HOLD_MAX. */
export async function grantMonthlyFreezes(profileId: string, now: Date = new Date()): Promise<number> {
  const claimed = await claimPerkUse(profileId, "freeze_grant", istMonthKey(now));
  if (!claimed) return 0;
  let added = 0;
  for (let i = 0; i < PLAN_MONTHLY_FREEZES; i++) {
    const n = await addStreakFreeze(profileId, PLAN_FREEZE_HOLD_MAX).catch(() => null);
    if (n !== null) added++;
  }
  return added;
}

function dateLabel(value: Date): string {
  return value.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
}

export type GrantOutcome =
  | { status: "granted"; purchaseId: string; plan: PlanId; expiresAt: Date }
  | { status: "already"; purchaseId: string; plan: PlanId; expiresAt: Date | null }
  | { status: "not_found" };

/**
 * Grant the pass for a paid Razorpay order. Safe to call from the verify route
 * and the webhook at the same time: the UPDATE ... WHERE granted_at IS NULL
 * claims the grant, so exactly one caller applies it.
 */
export async function grantPurchase(
  razorpayOrderId: string,
  razorpayPaymentId: string | null,
  now: Date = new Date()
): Promise<GrantOutcome> {
  const db = getDb();
  const [claimed] = await db
    .update(planPurchases)
    .set({
      status: "PAID",
      grantedAt: now,
      razorpayPaymentId: razorpayPaymentId ?? sql`${planPurchases.razorpayPaymentId}`,
      failureReason: null,
      updatedAt: now,
    })
    .where(
      and(
        eq(planPurchases.razorpayOrderId, razorpayOrderId),
        isNull(planPurchases.grantedAt),
        ne(planPurchases.status, "REFUNDED")
      )
    )
    .returning();

  if (!claimed) {
    const existing = await db.query.planPurchases.findFirst({ where: eq(planPurchases.razorpayOrderId, razorpayOrderId) });
    if (!existing) return { status: "not_found" };
    if (razorpayPaymentId && !existing.razorpayPaymentId) {
      await db.update(planPurchases).set({ razorpayPaymentId }).where(eq(planPurchases.id, existing.id));
    }
    return {
      status: "already",
      purchaseId: existing.id,
      plan: isPaidPlan(existing.plan) ? existing.plan : "FREE",
      expiresAt: existing.passExpiresAt,
    };
  }

  let profile: { id: string; userId: string; displayName: string; email: string | null } & PlanHolder;
  let expiresAt: Date;
  let plan: PlanId;
  try {
    const row = await db.query.userProfiles.findFirst({
      where: eq(userProfiles.id, claimed.profileId),
      columns: { id: true, userId: true, displayName: true, email: true, plan: true, planExpiresAt: true },
    });
    if (!row || !isPaidPlan(claimed.plan)) throw new Error("profile or plan missing");
    profile = row;
    const grant = computeGrant({
      current: row,
      plan: claimed.plan,
      days: claimed.days,
      currency: claimed.currency as Currency,
      now,
    });
    expiresAt = grant.expiresAt;
    plan = grant.plan;
    await db.update(userProfiles).set({ plan: grant.plan, planExpiresAt: grant.expiresAt }).where(eq(userProfiles.id, row.id));
    invalidateProfileCache(row.userId);
    await db
      .update(planPurchases)
      .set({ passStartsAt: grant.startsAt, passExpiresAt: grant.expiresAt, creditHours: grant.creditHours })
      .where(eq(planPurchases.id, claimed.id));
  } catch (error) {
    // Hand the claim back so the webhook retry (or the next verify) applies it.
    await db.update(planPurchases).set({ grantedAt: null }).where(eq(planPurchases.id, claimed.id));
    throw error;
  }

  // Notification, receipt email and freezes must not hold up the webhook / verify response.
  runInBackground(afterGrant({ purchase: claimed, profile, plan, expiresAt, now }), "plan after-grant");
  return { status: "granted", purchaseId: claimed.id, plan, expiresAt };
}

async function afterGrant({
  purchase,
  profile,
  plan,
  expiresAt,
  now,
}: {
  purchase: typeof planPurchases.$inferSelect;
  profile: { id: string; displayName: string; email: string | null };
  plan: PlanId;
  expiresAt: Date;
  now: Date;
}): Promise<void> {
  const label = PLAN_LABEL[plan];
  const tasks: Promise<unknown>[] = [
    createNotification({
      userId: profile.id,
      actorId: profile.id,
      type: "MILESTONE",
      referenceId: purchase.id,
      previewText: `you're on ${label} now ✨ your pass runs till ${dateLabel(expiresAt)}.`,
    }),
    grantMonthlyFreezes(profile.id, now),
  ];
  if (profile.email) {
    const mail = buildPlanReceiptEmail({
      displayName: profile.displayName,
      planLabel: label,
      amountLabel: formatPrice(purchase.amount, purchase.currency as Currency),
      periodLabel: purchase.isTest ? "1-day test pass" : purchase.period === "YEAR" ? "365 days" : "30 days",
      expiresLabel: dateLabel(expiresAt),
      receiptId: purchase.id,
      paymentId: purchase.razorpayPaymentId,
      paidOn: dateLabel(now),
    });
    tasks.push(
      sendEmail({ to: { email: profile.email, name: profile.displayName }, from: "billing", fromName: "CampusLoop", ...mail })
    );
  }
  const results = await Promise.allSettled(tasks);
  for (const r of results) if (r.status === "rejected") console.error("[plans] after-grant task failed:", r.reason);
}

/** A failed attempt. A later successful attempt on the same order still wins. */
export async function markPurchaseFailed(razorpayOrderId: string, reason: string): Promise<void> {
  await getDb()
    .update(planPurchases)
    .set({ status: "FAILED", failureReason: reason.slice(0, 500), updatedAt: new Date() })
    .where(and(eq(planPurchases.razorpayOrderId, razorpayOrderId), eq(planPurchases.status, "CREATED")));
}

/** refund.processed: mark refunded and take the refunded days off the pass. Idempotent. */
export async function markPaymentRefunded(razorpayPaymentId: string, now: Date = new Date()): Promise<boolean> {
  const db = getDb();
  const [purchase] = await db
    .update(planPurchases)
    .set({ status: "REFUNDED", refundedAt: now, updatedAt: now })
    .where(and(eq(planPurchases.razorpayPaymentId, razorpayPaymentId), ne(planPurchases.status, "REFUNDED")))
    .returning();
  if (!purchase) return false;
  if (!purchase.grantedAt) return true;

  const row = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.id, purchase.profileId),
    columns: { userId: true, planExpiresAt: true },
  });
  if (!row) return true;
  const next = expiryAfterRefund(row.planExpiresAt, purchase.days, now);
  await db
    .update(userProfiles)
    .set(next ? { planExpiresAt: next } : { plan: "FREE", planExpiresAt: null })
    .where(eq(userProfiles.id, purchase.profileId));
  invalidateProfileCache(row.userId);
  return true;
}

/**
 * Hourly job: expiry reminders 3 days and 1 day out, and the monthly streak
 * freezes for everyone with an active pass. Each step is once-only through
 * plan_perk_events, so running it more often is harmless.
 */
export async function runPlanSweep(now: Date = new Date()): Promise<{ reminders: number; freezes: number }> {
  const db = getDb();
  const active = await db
    .select({ id: userProfiles.id, plan: userProfiles.plan, planExpiresAt: userProfiles.planExpiresAt })
    .from(userProfiles)
    .where(and(isNotNull(userProfiles.planExpiresAt), gt(userProfiles.planExpiresAt, now), ne(userProfiles.plan, "FREE")))
    .limit(5000);

  let reminders = 0;
  let freezes = 0;
  const DAY = 86_400_000;
  for (const p of active) {
    const expires = p.planExpiresAt as Date;
    const left = expires.getTime() - now.getTime();
    const label = PLAN_LABEL[activePlan(p, now)];
    const step = left <= DAY ? "1d" : left <= 3 * DAY ? "3d" : null;
    if (step && (await claimPerkUse(p.id, `expiry_reminder_${step}`, istDayKey(expires)))) {
      const ok = await createNotification({
        userId: p.id,
        actorId: p.id,
        type: "MILESTONE",
        referenceId: `plan-expiry-${step}`,
        previewText:
          step === "1d"
            ? `your ${label} pass ends tomorrow. renew in Settings > Plan to keep your perks.`
            : `heads up: your ${label} pass ends in 3 days. renew any time, the days stack.`,
      }).catch(() => false);
      if (ok) reminders++;
    }
    freezes += await grantMonthlyFreezes(p.id, now).catch(() => 0);
  }
  return { reminders, freezes };
}

/** Purchases for the settings page receipts list, newest first. */
export async function listPurchases(profileId: string) {
  return getDb().query.planPurchases.findMany({
    where: and(eq(planPurchases.profileId, profileId), ne(planPurchases.status, "CREATED")),
    orderBy: (t, { desc }) => [desc(t.createdAt)],
    limit: 50,
  });
}

/** Drop the purchase rows left in CREATED for more than a day; nothing references them. */
export async function expireStaleOrders(now: Date = new Date()): Promise<void> {
  await getDb()
    .update(planPurchases)
    .set({ status: "FAILED", failureReason: "abandoned" })
    .where(and(eq(planPurchases.status, "CREATED"), lte(planPurchases.createdAt, new Date(now.getTime() - 86_400_000))));
}
