import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { planPurchases } from "@/server/db/schema";
import { verifyPaymentSignature } from "@/server/payments/razorpay";
import { grantPurchase } from "@/server/plans/server";
import { requireProfile } from "@/server/auth/require-profile";

export const dynamic = "force-dynamic";

/** Confirms a Checkout.js success callback by checking Razorpay's signature server-side, then grants the pass. */
export async function POST(req: Request) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;

    const body = (await req.json().catch(() => null)) as {
      razorpay_order_id?: unknown;
      razorpay_payment_id?: unknown;
      razorpay_signature?: unknown;
    } | null;
    const orderId = typeof body?.razorpay_order_id === "string" ? body.razorpay_order_id : "";
    const paymentId = typeof body?.razorpay_payment_id === "string" ? body.razorpay_payment_id : "";
    const signature = typeof body?.razorpay_signature === "string" ? body.razorpay_signature : "";

    if (!(await verifyPaymentSignature(orderId, paymentId, signature))) {
      return NextResponse.json({ error: "Payment verification failed" }, { status: 400 });
    }

    const purchase = await getDb().query.planPurchases.findFirst({
      where: and(eq(planPurchases.razorpayOrderId, orderId), eq(planPurchases.profileId, auth.profile.id)),
      columns: { id: true },
    });
    if (!purchase) return NextResponse.json({ error: "Payment not found" }, { status: 404 });

    const outcome = await grantPurchase(orderId, paymentId);
    if (outcome.status === "not_found") return NextResponse.json({ error: "Payment not found" }, { status: 404 });
    return NextResponse.json({
      success: true,
      plan: outcome.plan,
      expiresAt: outcome.expiresAt?.toISOString() ?? null,
      purchaseId: outcome.purchaseId,
    });
  } catch (error) {
    console.error("POST /api/payments/razorpay/verify error:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Payment received, still confirming. Check Settings > Plan in a minute." }, { status: 500 });
  }
}
