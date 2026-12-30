import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { verifyHuman } from "./turnstile";

const fetchMock = vi.fn();
const reply = (body: Record<string, unknown>) => fetchMock.mockResolvedValue({ json: async () => body });

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("TURNSTILE_SECRET_KEY", "test-secret");
  vi.spyOn(console, "error").mockImplementation(() => {});
  fetchMock.mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("verifyHuman", () => {
  it("passes without a call when no secret is set", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    expect(await verifyHuman(undefined, "join")).toEqual({ ok: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([undefined, null, "", 42, "x".repeat(2049)])("refuses a missing or malformed token (%#)", async (token) => {
    expect((await verifyHuman(token, "join")).ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts a good token for the same form", async () => {
    reply({ success: true, action: "ask" });
    expect(await verifyHuman("tok", "ask")).toEqual({ ok: true });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ secret: "test-secret", response: "tok" });
  });

  it("refuses a token made for another form", async () => {
    reply({ success: true, action: "college_request" });
    expect((await verifyHuman("tok", "join")).ok).toBe(false);
  });

  it("refuses a used or invalid token", async () => {
    reply({ success: false, "error-codes": ["timeout-or-duplicate"] });
    expect((await verifyHuman("tok", "join")).ok).toBe(false);
  });

  it("lets people through when the check itself is broken", async () => {
    fetchMock.mockRejectedValue(new Error("network"));
    expect(await verifyHuman("tok", "join")).toEqual({ ok: true });
    reply({ success: false, "error-codes": ["invalid-input-secret"] });
    expect(await verifyHuman("tok", "join")).toEqual({ ok: true });
  });
});
