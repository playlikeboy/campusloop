"use client";

/**
 * Client helper for Razorpay Checkout.js, for Plus / Pro passes.
 * Creates the order server-side (amount decided there), opens the payment
 * sheet, and verifies the result server-side. The webhook grants the pass too,
 * so a closed tab after paying still ends up on the plan.
 */

import type { PaidPlanId, PlanPeriod } from "@/lib/plans/catalog";

const CHECKOUT_SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";

export type PayResult =
  | { status: "paid"; plan: string; expiresAt: string | null }
  | { status: "dismissed" }
  | { status: "failed"; message: string; code?: string };

interface RazorpaySuccess {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open: () => void;
  on: (event: "payment.failed", cb: (resp: { error?: { description?: string } }) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

let scriptPromise: Promise<void> | null = null;

export function loadCheckoutScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("No window"));
  if (window.Razorpay) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = CHECKOUT_SCRIPT;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scriptPromise = null;
        reject(new Error("Could not load Razorpay. Check your connection."));
      };
      document.body.appendChild(script);
    });
  }
  return scriptPromise;
}

export async function buyPass(input: { plan: PaidPlanId; period: PlanPeriod; test?: boolean }): Promise<PayResult> {
  const res = await fetch("/api/payments/razorpay/order", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
    keyId?: string;
    razorpayOrderId?: string;
    amount?: number;
    currency?: string;
    description?: string;
    name?: string;
    email?: string;
  };
  if (!res.ok || !data.keyId || !data.razorpayOrderId) {
    return { status: "failed", message: data.error || "Could not start payment.", code: data.code };
  }

  try {
    await loadCheckoutScript();
  } catch (error) {
    return { status: "failed", message: error instanceof Error ? error.message : "Razorpay failed to load." };
  }
  const Razorpay = window.Razorpay;
  if (!Razorpay) return { status: "failed", message: "Razorpay failed to load." };

  return new Promise<PayResult>((resolve) => {
    let settled = false;
    let lastError: string | null = null;
    const finish = (result: PayResult) => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };

    const rzp = new Razorpay({
      key: data.keyId,
      order_id: data.razorpayOrderId,
      amount: data.amount,
      currency: data.currency ?? "INR",
      name: "CampusLoop",
      description: data.description ?? "CampusLoop pass",
      prefill: { name: data.name, email: data.email },
      // ds-allow: third-party checkout widget takes a hex
      theme: { color: "#22c55e" },
      handler: async (resp: RazorpaySuccess) => {
        try {
          const verify = await fetch("/api/payments/razorpay/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(resp),
          });
          const v = (await verify.json().catch(() => ({}))) as { plan?: string; expiresAt?: string | null; error?: string };
          if (verify.ok) finish({ status: "paid", plan: v.plan ?? input.plan, expiresAt: v.expiresAt ?? null });
          else finish({ status: "failed", message: v.error || "Payment could not be verified." });
        } catch {
          // The webhook still grants a real payment.
          finish({ status: "failed", message: "Payment received, still confirming. Check Settings > Plan in a minute." });
        }
      },
      modal: {
        ondismiss: () =>
          finish(lastError ? { status: "failed", message: lastError } : { status: "dismissed" }),
      },
    });
    rzp.on("payment.failed", (resp) => {
      // Razorpay keeps the sheet open for a retry; report only if they then close it.
      lastError = resp.error?.description || "Payment failed.";
    });
    rzp.open();
  });
}
