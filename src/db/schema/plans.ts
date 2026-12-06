import { bigserial, index, integer, pgTable, text, timestamp, uniqueIndex, boolean } from "drizzle-orm/pg-core";
import { createdAt, id, updatedAt } from "./common";
import { userProfiles } from "./users";

/**
 * One row per Plus / Pro pass checkout (drizzle/manual/0035_plans.sql).
 * CREATED -> PAID (plan granted once, granted_at set) | FAILED; PAID -> REFUNDED.
 * Amount is in the smallest currency unit and always set server-side.
 */
export const planPurchases = pgTable(
  "plan_purchases",
  {
    id: id(),
    profileId: text("profile_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    plan: text("plan").notNull(),
    period: text("period").notNull(),
    days: integer("days").notNull(),
    amount: integer("amount").notNull(),
    currency: text("currency").notNull(),
    razorpayOrderId: text("razorpay_order_id").notNull(),
    razorpayPaymentId: text("razorpay_payment_id"),
    status: text("status").default("CREATED").notNull(),
    failureReason: text("failure_reason"),
    /** Admin ₹1 test pass. */
    isTest: boolean("is_test").default(false).notNull(),
    /** Set once, in the same statement that claims the grant, so it happens exactly once. */
    grantedAt: timestamp("granted_at", { withTimezone: true }),
    passStartsAt: timestamp("pass_starts_at", { withTimezone: true }),
    passExpiresAt: timestamp("pass_expires_at", { withTimezone: true }),
    creditHours: integer("credit_hours").default(0).notNull(),
    refundedAt: timestamp("refunded_at", { withTimezone: true }),
    createdAt,
    updatedAt,
  },
  (t) => [
    uniqueIndex("plan_purchases_rzp_order_idx").on(t.razorpayOrderId),
    index("plan_purchases_profile_idx").on(t.profileId, t.createdAt),
  ]
);

/** Razorpay webhook event ids already handled, so a retried delivery is a no-op. */
export const razorpayWebhookEvents = pgTable("razorpay_webhook_events", {
  eventId: text("event_id").primaryKey(),
  event: text("event").notNull(),
  createdAt,
});

/**
 * Plan perk usage and once-only jobs. Unique on (profile, perk, period, ref):
 * - ai_study: period = IST day, ref = random  -> count per day
 * - post_boost: period = ISO week, ref = ''   -> one per week
 * - freeze_grant: period = YYYY-MM, ref = ''  -> once a month
 * - expiry_reminder_3d / _1d: period = expiry date, ref = '' -> once per pass
 */
export const planPerkEvents = pgTable(
  "plan_perk_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    profileId: text("profile_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    perk: text("perk").notNull(),
    periodKey: text("period_key").notNull(),
    refId: text("ref_id").default("").notNull(),
    createdAt,
  },
  (t) => [uniqueIndex("plan_perk_events_once_idx").on(t.profileId, t.perk, t.periodKey, t.refId)]
);

export type PlanPurchase = typeof planPurchases.$inferSelect;
