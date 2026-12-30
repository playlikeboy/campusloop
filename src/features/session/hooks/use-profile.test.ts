import { afterEach, describe, expect, it, vi } from "vitest";

const hasAuthCookie = vi.fn(() => false);
const fetcher = vi.fn(async () => ({ id: "me" }));
vi.mock("@/features/auth/lib/auth-cookie", () => ({ hasAuthCookie }));
vi.mock("@/lib/browser/api", () => ({ fetcher, updateProfile: vi.fn() }));

const { profileFetcher } = await import("./use-profile");

afterEach(() => {
  fetcher.mockClear();
});

describe("profileFetcher", () => {
  it("does not call /api/profile/me without a session cookie, and fails like a 401", async () => {
    hasAuthCookie.mockReturnValue(false);
    await expect(profileFetcher("/api/profile/me")).rejects.toMatchObject({ status: 401 });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("fetches the profile when a session cookie exists", async () => {
    hasAuthCookie.mockReturnValue(true);
    await expect(profileFetcher("/api/profile/me")).resolves.toEqual({ id: "me" });
    expect(fetcher).toHaveBeenCalledWith("/api/profile/me");
  });
});
