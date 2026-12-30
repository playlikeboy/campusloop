import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb } from "@/test/fake-db";

let db: FakeDb;
const isBlockedEitherWay = vi.fn(async () => false);
const followUser = vi.fn(async () => ({ created: true, isFriend: false }));
const createNotification = vi.fn(async () => true);

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/platform/server-cache", () => ({ getCachedAuthUser: vi.fn(async () => ({ id: "user-me" })) }));
vi.mock("@/server/social/blocks", () => ({ isBlockedEitherWay }));
vi.mock("@/server/notifications/notifications", () => ({ createNotification }));
vi.mock("@/server/social/follows", () => ({
  followUser,
  unfollowUser: vi.fn(async () => {}),
  getFollowCounts: vi.fn(async () => ({ followersCount: 1, followingCount: 0 })),
}));

const { POST } = await import("./route");
const follow = () => POST(new Request("http://x", { method: "POST" }), { params: Promise.resolve({ username: "them" }) });

beforeEach(() => {
  db = createFakeDb();
  db.query.userProfiles.findFirst
    .mockResolvedValueOnce({ id: "me", username: "me", displayName: "Me" })
    .mockResolvedValueOnce({ id: "them", username: "them", status: "ACTIVE" });
  isBlockedEitherWay.mockReset().mockResolvedValue(false);
  followUser.mockClear();
  createNotification.mockClear();
});

describe("POST /api/profile/[username]/follow", () => {
  it("403s across a block and creates no edge", async () => {
    isBlockedEitherWay.mockResolvedValue(true);
    const res = await follow();
    expect(res.status).toBe(403);
    expect(followUser).not.toHaveBeenCalled();
    expect(createNotification).not.toHaveBeenCalled();
  });

  it("follows and notifies otherwise", async () => {
    const res = await follow();
    expect(res.status).toBe(200);
    expect(followUser).toHaveBeenCalledWith("me", "them");
    expect(createNotification).toHaveBeenCalledTimes(1);
  });
});
