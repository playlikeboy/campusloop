import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { razorpayWebhookEvents } from "@/server/db/schema";
import { verifyWebhookSignature, webhookEventId } from "@/server/payments/razorpay";
import { handleRazorpayWebhook } from "@/server/payments/webhook";
import { grantPurchase, markPaymentRefunded, markPurchaseFailed } from "@/server/plans/server";

export const dynamic = "force-dynamic";

/**
 * Razorpay webhook: https://campusloop.space/api/webhooks/razorpay
 * Events: payment.captured, order.paid, payment.failed, refund.processed.
 * Signature: HMAC-SHA256 of the raw body with RAZORPAY_WEBHOOK_SECRET, in
 * x-razorpay-signature. Event ids are stored in razorpay_webhook_events, so a
 * retried delivery is a no-op. Always answers JSON.
 */
export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const result = await handleRazorpayWebhook(
      rawBody,
      { signature: req.headers.get("x-razorpay-signature"), eventId: req.headers.get("x-razorpay-event-id") },
      {
        verify: (body, sig) => verifyWebhookSignature(body, sig),
        eventId: webhookEventId,
        claimEvent: async (eventId, event) => {
          const rows = await getDb()
            .insert(razorpayWebhookEvents)
            .values({ eventId, event })
            .onConflictDoNothing()
            .returning({ eventId: razorpayWebhookEvents.eventId });
          return rows.length > 0;
        },
        releaseEvent: async (eventId) => {
          await getDb().delete(razorpayWebhookEvents).where(eq(razorpayWebhookEvents.eventId, eventId));
        },
        grant: (orderId, paymentId) => grantPurchase(orderId, paymentId),
        fail: (orderId, reason) => markPurchaseFailed(orderId, reason),
        refund: (paymentId) => markPaymentRefunded(paymentId),
      }
    );
    return NextResponse.json(result.body, { status: result.status, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Razorpay webhook error:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}

export function GET() {
  return NextResponse.json({ error: "Method not allowed" }, { status: 405, headers: { Allow: "POST" } });
}
