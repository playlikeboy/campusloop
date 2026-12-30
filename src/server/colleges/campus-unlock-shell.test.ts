import { beforeEach, expect, it, vi } from "vitest";

const getCampusOpen = vi.fn();
const institution = { id: "college-1", slug: "college-1", source: "admin" };
const findFirst = vi.fn(async () => ({ id: "p1", userId: "u1", institution }));

vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock("@/server/db", () => ({ getDb: () => ({ query: { userProfiles: { findFirst } } }) }));
vi.mock("./campus-unlock-server", () => ({ getCampusOpen }));
// React `cache` only memoizes inside a server request; tests call through directly.
vi.mock("react", async (orig) => ({
  ...(await orig<typeof import("react")>()),
  cache: <T>(fn: T) => fn,
}));

const { __clearServerCachesForTests, getCachedUserProfile, loadShellProfile } = await import("@/server/platform/server-cache");

beforeEach(() => {
  __clearServerCachesForTests();
});

async function shellProfile() {
  return await loadShellProfile((await getCachedUserProfile("u1")) as never);
}

it("tells the menus when the member's college is open", async () => {
  getCampusOpen.mockResolvedValue(true);
  expect((await shellProfile())?.campusOpen).toBe(true);
  expect(getCampusOpen).toHaveBeenCalledWith(institution);
});

it("does not count members for callers that only need the profile", async () => {
  getCampusOpen.mockClear();
  await getCachedUserProfile("u1");
  expect(getCampusOpen).not.toHaveBeenCalled();
});

it("sends nothing while it is closed", async () => {
  getCampusOpen.mockResolvedValue(false);
  expect(await shellProfile()).not.toHaveProperty("campusOpen");
});
