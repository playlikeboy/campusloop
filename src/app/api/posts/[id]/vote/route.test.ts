import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
const profile = fakeProfile({ id: "me" });
const isBlockedEitherWay = vi.fn(async () => false);
const viewerCanReadPost = vi.fn(async () => true);

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () => ({ ok: true, user: { id: "user-me" }, profile })),
}));
vi.mock("@/server/auth/trust-server", () => ({ requireCapability: vi.fn(async () => null) }));
vi.mock("@/server/social/blocks", () => ({ isBlockedEitherWay }));
vi.mock("@/server/posts/post-visibility", () => ({ viewerCanReadPost }));
vi.mock("@/server/platform/background", () => ({ runInBackground: vi.fn() }));
vi.mock("@/server/notifications/notifications", () => ({ createNotification: vi.fn(async () => true) }));
vi.mock("@/server/recommendations/engagement-stats", () => ({ bumpPostStat: vi.fn() }));

const { POST } = await import("./route");
const vote = (value: number) =>
  POST(new Request("http://x", { method: "POST", body: JSON.stringify({ value }) }), {
    params: Promise.resolve({ id: "p1" }),
  });

beforeEach(() => {
  db = createFakeDb();
  isBlockedEitherWay.mockReset().mockResolvedValue(false);
  viewerCanReadPost.mockReset().mockResolvedValue(true);
});

describe("POST /api/posts/[id]/vote", () => {
  it("404s on a post that is not live", async () => {
    db.rows.posts = [{ id: "p1", authorId: "a", status: "HIDDEN", communityId: null }];
    expect((await vote(1)).status).toBe(404);
    expect(db.writes).toHaveLength(0);
  });

  it("404s when the viewer cannot read the post", async () => {
    db.rows.posts = [{ id: "p1", authorId: "a", status: "PUBLISHED", communityId: "c1" }];
    viewerCanReadPost.mockResolvedValue(false);
    expect((await vote(1)).status).toBe(404);
  });

  it("403s across a block", async () => {
    db.rows.posts = [{ id: "p1", authorId: "a", status: "PUBLISHED", communityId: null }];
    isBlockedEitherWay.mockResolvedValue(true);
    expect((await vote(1)).status).toBe(403);
    expect(db.writes).toHaveLength(0);
  });

  it("casts a vote on a live, readable post", async () => {
    db.rows.posts = [{ id: "p1", authorId: "a", status: "PUBLISHED", communityId: null }];
    const res = await vote(1);
    expect(res.status).toBe(200);
    expect(db.writes.filter((w) => w.op === "insert")).toHaveLength(1);
  });
});
