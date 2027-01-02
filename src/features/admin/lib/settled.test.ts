import { afterEach, describe, expect, it, vi } from "vitest";
import { settled } from "./settled";

afterEach(() => vi.restoreAllMocks());

describe("settled", () => {
  it("passes the action's own answer through", async () => {
    await expect(settled(Promise.resolve({ ok: true as const, id: "a" }))).resolves.toEqual({ ok: true, id: "a" });
  });

  it("turns a thrown error into a failed result instead of rejecting", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(settled(Promise.reject(new Error("network")), "Try again.")).resolves.toEqual({ ok: false, error: "Try again." });
  });
});
