import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { planPurchases } from "@/server/db/schema";
import { createRazorpayOrder, getRazorpayKeyId, isRazorpayConfigured } from "@/server/payments/razorpay";
import { isPaidPlan, isPlanPeriod, PLAN_LABEL } from "@/lib/plans/catalog";
import { currencyForProfile, findReusableOrder, quote } from "@/server/plans/checkout-server";
import { requireProfile } from "@/server/auth/require-profile";

export const dynamic = "force-dynamic";

/**
 * Start a Plus / Pro pass checkout. Body: { plan: "PLUS"|"PRO", period: "MONTH"|"YEAR", test?: true }.
 * The amount and currency are decided here from src/lib/plans/catalog.ts, never from the client.
 */
export async function POST(req: Request) {
  try {
    if (!isRazorpayConfigured()) {
      return NextResponse.json({ error: "Payments are not available right now." }, { status: 503 });
    }
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const body = (await req.json().catch(() => null)) as { plan?: unknown; period?: unknown; test?: unknown } | null;
    if (!isPaidPlan(body?.plan) || !isPlanPeriod(body?.period)) {
      return NextResponse.json({ error: "Pick a plan and a period." }, { status: 400 });
    }

    const currency = await currencyForProfile(profile, req.headers.get("cf-ipcountry"));
    const q = quote({
      holder: profile,
      role: profile.role,
      plan: body.plan,
      period: body.period,
      currency,
      test: body?.test === true,
    });
    if (!q.ok) return NextResponse.json({ error: q.error, code: q.code }, { status: q.status });

    let purchase = await findReusableOrder(profile.id, q);
    if (!purchase) {
      const purchaseId = crypto.randomUUID();
      const order = await createRazorpayOrder({
        amount: q.amount,
        currency: q.currency,
        receipt: `cl_${purchaseId.slice(0, 30)}`,
        notes: { profileId: profile.id, purchaseId, plan: q.plan, period: q.period, test: q.isTest ? "1" : "0" },
      });
      [purchase] = await getDb()
        .insert(planPurchases)
        .values({
          id: purchaseId,
          profileId: profile.id,
          plan: q.plan,
          period: q.period,
          days: q.days,
          amount: q.amount,
          currency: q.currency,
          razorpayOrderId: order.id,
          isTest: q.isTest,
        })
        .returning();
    }

    return NextResponse.json({
      keyId: getRazorpayKeyId(),
      razorpayOrderId: purchase.razorpayOrderId,
      amount: purchase.amount,
      currency: purchase.currency,
      description: `CampusLoop ${PLAN_LABEL[q.plan]}${q.isTest ? " (test)" : ""}, ${q.days} days`,
      name: profile.displayName,
      email: profile.email ?? undefined,
    });
  } catch (error) {
    console.error("POST /api/payments/razorpay/order error:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not start payment. Please try again." }, { status: 500 });
  }
}
