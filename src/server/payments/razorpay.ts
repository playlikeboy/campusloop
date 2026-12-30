/**
 * Razorpay REST + signature helpers for Plus / Pro pass purchases.
 *
 * Flow: /api/payments/razorpay/order creates a plan_purchases row and a
 * Razorpay order (amount from src/lib/plans/catalog.ts, never the client) ->
 * Checkout.js on /pricing -> /api/payments/razorpay/verify checks the payment
 * signature -> grantPurchase(). The webhook at /api/webhooks/razorpay calls the
 * same grant, so a closed tab after paying still gets the pass. Whichever
 * arrives first grants; the other is a no-op.
 *
 * Uses the REST API and Web Crypto directly (no SDK) so it runs on Workers.
 * Never log key ids, secrets or signatures.
 */

import type { Currency } from "@/lib/plans/catalog";

const API_BASE = "https://api.razorpay.com/v1";

export function getRazorpayKeyId(): string | null {
  return process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || null;
}

export function isRazorpayConfigured(): boolean {
  return Boolean(getRazorpayKeyId() && process.env.RAZORPAY_KEY_SECRET);
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Constant-time string compare, so signature checks don't leak timing. The
 * loop always runs over the longer input; a length mismatch still fails.
 */
export function safeEqual(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/** Checkout.js success payload: HMAC_SHA256(order_id + "|" + payment_id, key_secret). */
export async function verifyPaymentSignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  signature: string,
  secret = process.env.RAZORPAY_KEY_SECRET
): Promise<boolean> {
  if (!secret || !razorpayOrderId || !razorpayPaymentId || !signature) return false;
  const expected = await hmacSha256Hex(secret, `${razorpayOrderId}|${razorpayPaymentId}`);
  return safeEqual(expected, signature.trim().toLowerCase());
}

/** Webhook: HMAC_SHA256(raw request body, webhook secret) in X-Razorpay-Signature. */
export async function verifyWebhookSignature(
  rawBody: string,
  signature: string | null,
  secret = process.env.RAZORPAY_WEBHOOK_SECRET
): Promise<boolean> {
  if (!secret || !signature) return false;
  const expected = await hmacSha256Hex(secret, rawBody);
  return safeEqual(expected, signature.trim().toLowerCase());
}

export interface RazorpayOrder {
  id: string;
  amount: number;
  currency: string;
  status: string;
}

/**
 * Create a Razorpay order. `amount` is in the smallest unit (paise / cents).
 * USD orders need International Payments switched on in the Razorpay dashboard.
 */
export async function createRazorpayOrder(
  input: { amount: number; currency: Currency; receipt: string; notes?: Record<string, string> },
  fetchImpl: typeof fetch = fetch
): Promise<RazorpayOrder> {
  const keyId = getRazorpayKeyId();
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !secret) throw new Error("Razorpay is not configured");
  if (!Number.isInteger(input.amount) || input.amount < 100) throw new Error("Invalid amount");

  const res = await fetchImpl(`${API_BASE}/orders`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${keyId}:${secret}`)}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: input.amount,
      currency: input.currency,
      receipt: input.receipt.slice(0, 40),
      notes: input.notes ?? {},
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    // Razorpay error bodies hold a description and code, never our credentials.
    throw new Error(`Razorpay order creation failed (${res.status}): ${detail.slice(0, 200)}`);
  }
  return (await res.json()) as RazorpayOrder;
}

/** Shape of the webhook fields we read. */
export interface RazorpayWebhookEvent {
  event?: string;
  created_at?: number;
  payload?: {
    payment?: { entity?: { id?: string; order_id?: string; error_description?: string; status?: string } };
    order?: { entity?: { id?: string } };
    refund?: { entity?: { id?: string; payment_id?: string; amount?: number } };
  };
}

/** Razorpay sends x-razorpay-event-id; fall back to a body hash so retries still dedupe. */
export async function webhookEventId(headerId: string | null, rawBody: string): Promise<string> {
  const id = headerId?.trim();
  if (id && /^[A-Za-z0-9_-]{1,100}$/.test(id)) return id;
  return `body_${(await hmacSha256Hex("razorpay-event", rawBody)).slice(0, 40)}`;
}
