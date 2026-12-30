import type { RazorpayWebhookEvent } from "./razorpay";

export interface WebhookDeps {
  verify: (rawBody: string, signature: string | null) => Promise<boolean>;
  eventId: (headerId: string | null, rawBody: string) => Promise<string>;
  /** Insert the event id; false when it was already processed. */
  claimEvent: (eventId: string, event: string) => Promise<boolean>;
  /** Undo claimEvent so Razorpay's retry gets another go after a failure. */
  releaseEvent: (eventId: string) => Promise<void>;
  grant: (razorpayOrderId: string, razorpayPaymentId: string | null) => Promise<unknown>;
  fail: (razorpayOrderId: string, reason: string) => Promise<void>;
  refund: (razorpayPaymentId: string) => Promise<unknown>;
}

export interface WebhookResult {
  status: number;
  body: Record<string, unknown>;
}

const HANDLED = new Set(["payment.captured", "order.paid", "payment.failed", "refund.processed"]);

/**
 * Razorpay webhook core, free of Next and the database so it is unit-tested.
 * Bad signature -> 400. Duplicate event -> 200 without side effects.
 * A handler error -> 500 with the event released, so Razorpay retries it.
 */
export async function handleRazorpayWebhook(
  rawBody: string,
  headers: { signature: string | null; eventId: string | null },
  deps: WebhookDeps
): Promise<WebhookResult> {
  if (!(await deps.verify(rawBody, headers.signature))) {
    return { status: 400, body: { error: "Invalid signature" } };
  }

  let event: RazorpayWebhookEvent;
  try {
    event = JSON.parse(rawBody) as RazorpayWebhookEvent;
  } catch {
    return { status: 400, body: { error: "Invalid JSON" } };
  }

  const name = event.event ?? "";
  if (!HANDLED.has(name)) return { status: 200, body: { ok: true, ignored: name || "unknown" } };

  const id = await deps.eventId(headers.eventId, rawBody);
  if (!(await deps.claimEvent(id, name))) return { status: 200, body: { ok: true, duplicate: true } };

  const payment = event.payload?.payment?.entity;
  const orderId = payment?.order_id || event.payload?.order?.entity?.id || null;

  try {
    if ((name === "payment.captured" || name === "order.paid") && orderId) {
      await deps.grant(orderId, payment?.id ?? null);
    } else if (name === "payment.failed" && orderId) {
      await deps.fail(orderId, payment?.error_description || "Payment failed");
    } else if (name === "refund.processed") {
      const paymentId = event.payload?.refund?.entity?.payment_id || payment?.id;
      if (paymentId) await deps.refund(paymentId);
    }
    return { status: 200, body: { ok: true } };
  } catch (error) {
    await deps.releaseEvent(id).catch(() => {});
    console.error("[razorpay webhook] handler failed:", error instanceof Error ? error.message : error);
    return { status: 500, body: { error: "Webhook processing failed" } };
  }
}
