import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { verifyWebhookSignature } from "./razorpay";
import { handleRazorpayWebhook, type WebhookDeps } from "./webhook";

const SECRET = "whsec_test";
const sign = (body: string) => createHmac("sha256", SECRET).update(body).digest("hex");

function deps(overrides: Partial<WebhookDeps> = {}) {
  const seen = new Set<string>();
  const d = {
    verify: (body: string, sig: string | null) => verifyWebhookSignature(body, sig, SECRET),
    eventId: async (h: string | null) => h ?? "evt_fallback",
    claimEvent: vi.fn(async (id: string) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    }),
    releaseEvent: vi.fn(async (id: string) => {
      seen.delete(id);
    }),
    grant: vi.fn(async () => undefined),
    fail: vi.fn(async () => undefined),
    refund: vi.fn(async () => undefined),
    ...overrides,
  };
  return d;
}

const captured = JSON.stringify({
  event: "payment.captured",
  payload: { payment: { entity: { id: "pay_1", order_id: "order_1" } } },
});

describe("razorpay webhook", () => {
  it("rejects a bad signature with 400 and does nothing", async () => {
    const d = deps();
    const r = await handleRazorpayWebhook(captured, { signature: "deadbeef", eventId: "evt_1" }, d);
    expect(r.status).toBe(400);
    expect(d.grant).not.toHaveBeenCalled();
    expect(d.claimEvent).not.toHaveBeenCalled();
  });

  it("grants on payment.captured and is idempotent on a retry", async () => {
    const d = deps();
    const r1 = await handleRazorpayWebhook(captured, { signature: sign(captured), eventId: "evt_1" }, d);
    const r2 = await handleRazorpayWebhook(captured, { signature: sign(captured), eventId: "evt_1" }, d);
    expect(r1).toEqual({ status: 200, body: { ok: true } });
    expect(r2.status).toBe(200);
    expect(r2.body.duplicate).toBe(true);
    expect(d.grant).toHaveBeenCalledTimes(1);
    expect(d.grant).toHaveBeenCalledWith("order_1", "pay_1");
  });

  it("grants on order.paid using the order entity", async () => {
    const body = JSON.stringify({ event: "order.paid", payload: { order: { entity: { id: "order_9" } } } });
    const d = deps();
    await handleRazorpayWebhook(body, { signature: sign(body), eventId: "evt_9" }, d);
    expect(d.grant).toHaveBeenCalledWith("order_9", null);
  });

  it("records payment.failed", async () => {
    const body = JSON.stringify({
      event: "payment.failed",
      payload: { payment: { entity: { id: "pay_2", order_id: "order_2", error_description: "card declined" } } },
    });
    const d = deps();
    await handleRazorpayWebhook(body, { signature: sign(body), eventId: "evt_2" }, d);
    expect(d.fail).toHaveBeenCalledWith("order_2", "card declined");
  });

  it("handles refund.processed by payment id", async () => {
    const body = JSON.stringify({
      event: "refund.processed",
      payload: { refund: { entity: { id: "rfnd_1", payment_id: "pay_3" } } },
    });
    const d = deps();
    await handleRazorpayWebhook(body, { signature: sign(body), eventId: "evt_3" }, d);
    expect(d.refund).toHaveBeenCalledWith("pay_3");
  });

  it("ignores events it does not handle without claiming them", async () => {
    const body = JSON.stringify({ event: "payment.authorized", payload: {} });
    const d = deps();
    const r = await handleRazorpayWebhook(body, { signature: sign(body), eventId: "evt_4" }, d);
    expect(r.status).toBe(200);
    expect(d.claimEvent).not.toHaveBeenCalled();
  });

  it("returns 500 and releases the event when a handler throws, so the retry works", async () => {
    let calls = 0;
    const d = deps({
      grant: vi.fn(async () => {
        calls++;
        if (calls === 1) throw new Error("db down");
      }),
    });
    const r1 = await handleRazorpayWebhook(captured, { signature: sign(captured), eventId: "evt_5" }, d);
    expect(r1.status).toBe(500);
    expect(d.releaseEvent).toHaveBeenCalledWith("evt_5");
    const r2 = await handleRazorpayWebhook(captured, { signature: sign(captured), eventId: "evt_5" }, d);
    expect(r2).toEqual({ status: 200, body: { ok: true } });
    expect(calls).toBe(2);
  });

  it("rejects invalid JSON with a valid signature", async () => {
    const d = deps();
    const r = await handleRazorpayWebhook("not json", { signature: sign("not json"), eventId: null }, d);
    expect(r.status).toBe(400);
  });
});
