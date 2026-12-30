import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb } from "@/test/fake-db";

const requireAdminApi = vi.fn();
const fetchSpy = vi.fn();

vi.mock("@/server/db", () => ({ getDb: () => createFakeDb() }));
vi.mock("@/server/admin/guard", () => ({ requireAdminApi }));

const { POST } = await import("./route");

const run = (action: string, payload: Record<string, unknown> = {}) =>
  POST(
    new NextRequest("http://x/api/admin/composio", {
      method: "POST",
      body: JSON.stringify({ action, payload }),
    })
  );

beforeEach(() => {
  requireAdminApi
    .mockReset()
    .mockResolvedValue({ authorized: true, profile: { id: "admin", role: "ADMIN" } });
  fetchSpy.mockReset().mockResolvedValue(new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchSpy);
  for (const name of [
    "CLOUDFLARE_API_TOKEN",
    "CLOUDFLARE_ZONE_ID",
    "DISCORD_WEBHOOK_URL",
    "DISCORD_MODERATION_WEBHOOK_URL",
    "TELEGRAM_BOT_TOKEN",
    "TELEGRAM_CHAT_ID",
  ]) {
    vi.stubEnv(name, "");
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("POST /api/admin/composio", () => {
  const actions = [
    ["purge_cloudflare", {}, "Cloudflare integration is not configured"],
    ["dispatch_alert", { channel: "discord" }, "Discord webhook integration is not configured"],
    ["dispatch_alert", { channel: "telegram" }, "Telegram integration is not configured"],
  ] as const;

  it.each(actions)(
    "%s %j reports 501 instead of a fake success when it is not set up",
    async (action, payload, message) => {
      const res = await run(action, payload);
      expect(res.status).toBe(501);
      const body = (await res.json()) as { error: string; success?: boolean };
      expect(body.error).toContain(message);
      expect(body.success).toBeUndefined();
      expect(fetchSpy).not.toHaveBeenCalled();
    }
  );

  it("reports a failed Cloudflare purge as a failure", async () => {
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "test-token");
    vi.stubEnv("CLOUDFLARE_ZONE_ID", "test-zone");
    fetchSpy.mockResolvedValue(Response.json({ errors: [{ message: "Bad zone" }] }, { status: 400 }));
    const res = await run("purge_cloudflare");
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "Cloudflare API error: Bad zone" });
  });

  it("does nothing for someone who is not an admin", async () => {
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "test-token");
    vi.stubEnv("CLOUDFLARE_ZONE_ID", "test-zone");
    requireAdminApi.mockResolvedValue({
      authorized: false,
      errorResponse: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });
    expect((await run("purge_cloudflare")).status).toBe(403);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
