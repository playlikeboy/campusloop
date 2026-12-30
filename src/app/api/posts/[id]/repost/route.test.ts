import { beforeEach, describe, expect, it, vi } from "vitest";
import { posts } from "@/server/db/schema";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
const profile = fakeProfile({ isCollegeVerified: false, status: "ACTIVE" });
const createNotification = vi.fn();

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () => ({ ok: true, user: { id: "user-me" }, profile })),
}));
vi.mock("@/server/auth/trust-server", () => ({
  requireCapability: vi.fn(async () => null),
  shouldHoldMemberPost: vi.fn(async () => false),
}));
vi.mock("@/server/posts/post-visibility", () => ({ isCampusOnlyPost: () => false, viewerCanReadPost: async () => true }));
vi.mock("@/server/platform/background", () => ({ runInBackground: () => {} }));
vi.mock("@/server/notifications/notifications", () => ({ createNotification }));

const { POST } = await import("./route");

const repost = (body: Record<string, unknown>) =>
  POST(new Request("http://x/api/posts/p1/repost", { method: "POST", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: "p1" }),
  });
const saved = () => db.writes.find((w) => w.table === posts)?.data as Record<string, unknown> | undefined;

beforeEach(() => {
  db = createFakeDb();
  db.rows.posts = [{ id: "p1", authorId: "other", body: "Original", type: "NORMAL", status: "PUBLISHED" }];
  createNotification.mockClear();
});

describe("POST /api/posts/[id]/repost", () => {
  it("publishes a plain repost with the original text", async () => {
    expect((await repost({})).status).toBe(201);
    expect(saved()).toMatchObject({ body: "Original", repostComment: null, status: "PUBLISHED" });
    expect(createNotification).toHaveBeenCalledTimes(1);
  });

  it("holds an advert added to a repost and does not notify anyone", async () => {
    expect((await repost({ commentary: "Buy here https://telegra.ph/hr-tools" })).status).toBe(201);
    expect(saved()).toMatchObject({ status: "PENDING_REVIEW" });
    expect(createNotification).not.toHaveBeenCalled();
  });

  it("ignores commentary that is not text", async () => {
    expect((await repost({ commentary: { a: 1 } })).status).toBe(201);
    expect(saved()).toMatchObject({ body: "Original" });
  });
});
