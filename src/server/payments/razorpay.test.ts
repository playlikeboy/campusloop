import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRazorpayOrder,
  hmacSha256Hex,
  safeEqual,
  verifyPaymentSignature,
  verifyWebhookSignature,
  webhookEventId,
} from "./razorpay";

const SECRET = "test_secret_123";

describe("razorpay signatures", () => {
  it("matches Node's HMAC-SHA256 hex digest", async () => {
    const expected = createHmac("sha256", SECRET).update("hello").digest("hex");
    expect(await hmacSha256Hex(SECRET, "hello")).toBe(expected);
  });

  it("verifies checkout signatures over order_id|payment_id", async () => {
    const sig = createHmac("sha256", SECRET).update("order_1|pay_1").digest("hex");
    expect(await verifyPaymentSignature("order_1", "pay_1", sig, SECRET)).toBe(true);
    expect(await verifyPaymentSignature("order_1", "pay_2", sig, SECRET)).toBe(false);
    expect(await verifyPaymentSignature("order_1", "pay_1", sig, undefined)).toBe(false);
    expect(await verifyPaymentSignature("order_1", "pay_1", "", SECRET)).toBe(false);
  });

  it("verifies webhook signatures over the raw body", async () => {
    const body = '{"event":"payment.captured"}';
    const sig = createHmac("sha256", SECRET).update(body).digest("hex");
    expect(await verifyWebhookSignature(body, sig, SECRET)).toBe(true);
    expect(await verifyWebhookSignature(`${body} `, sig, SECRET)).toBe(false);
    expect(await verifyWebhookSignature(body, null, SECRET)).toBe(false);
    expect(await verifyWebhookSignature(body, sig, "")).toBe(false);
    expect(await verifyWebhookSignature(body, sig.slice(0, 63), SECRET)).toBe(false);
  });

  it("safeEqual rejects different lengths and contents", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual("", "a")).toBe(false);
  });

  it("uses the Razorpay event id header, else a stable body hash", async () => {
    expect(await webhookEventId("evt_ABC123", "{}")).toBe("evt_ABC123");
    const a = await webhookEventId(null, '{"a":1}');
    expect(a).toBe(await webhookEventId("bad id!", '{"a":1}'));
    expect(a).not.toBe(await webhookEventId(null, '{"a":2}'));
  });
});

describe("createRazorpayOrder (mocked fetch, never a real charge)", () => {
  const env = { ...process.env };
  beforeEach(() => {
    process.env.RAZORPAY_KEY_ID = "rzp_test_dummy";
    process.env.RAZORPAY_KEY_SECRET = "dummy_secret";
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it("posts amount, currency and receipt with basic auth", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "order_x", amount: 4900, currency: "INR", status: "created" })));
    const order = await createRazorpayOrder({ amount: 4900, currency: "INR", receipt: "cl_1" }, fetchMock as unknown as typeof fetch);
    expect(order.id).toBe("order_x");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.razorpay.com/v1/orders");
    expect(JSON.parse(String(init.body))).toMatchObject({ amount: 4900, currency: "INR", receipt: "cl_1" });
    expect((init.headers as Record<string, string>).Authorization).toBe(`Basic ${btoa("rzp_test_dummy:dummy_secret")}`);
  });

  it("supports USD and rejects tiny or fractional amounts", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "order_y", amount: 299, currency: "USD", status: "created" })));
    await createRazorpayOrder({ amount: 299, currency: "USD", receipt: "r" }, fetchMock as unknown as typeof fetch);
    expect(JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body)).currency).toBe("USD");
    await expect(createRazorpayOrder({ amount: 50, currency: "INR", receipt: "r" }, fetchMock as unknown as typeof fetch)).rejects.toThrow();
    await expect(createRazorpayOrder({ amount: 100.5, currency: "INR", receipt: "r" }, fetchMock as unknown as typeof fetch)).rejects.toThrow();
  });

  it("throws on an API error", async () => {
    const fetchMock = vi.fn(async () => new Response('{"error":{"description":"bad"}}', { status: 400 }));
    await expect(createRazorpayOrder({ amount: 4900, currency: "INR", receipt: "r" }, fetchMock as unknown as typeof fetch)).rejects.toThrow(/400/);
  });
});
