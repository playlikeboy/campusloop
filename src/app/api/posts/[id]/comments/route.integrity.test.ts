import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_COMMENT_CHARS } from "@/config/feed";
import { comments } from "@/server/db/schema";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () => ({ ok: true, user: { id: "user-me" }, profile: fakeProfile() })),
}));
vi.mock("@/server/auth/trust-server", () => ({ requireCapability: vi.fn(async () => null) }));
vi.mock("@/server/platform/server-cache", () => ({ getCachedAuthUser: vi.fn(async () => null) }));
vi.mock("@/server/notifications/notifications", () => ({
  createNotification: vi.fn(async () => true),
  notifyMentions: vi.fn(async () => {}),
  cleanNotificationSnippet: (text: string) => text,
}));
vi.mock("@/server/social/blocks", () => ({ isBlockedEitherWay: vi.fn(async () => false) }));
vi.mock("@/server/platform/background", () => ({
  runInBackground: (p: Promise<unknown>) => p?.catch?.(() => {}),
}));
vi.mock("@/server/streaks/streak-service", () => ({ recordStreakActivity: vi.fn(async () => {}) }));
vi.mock("@/server/recommendations/engagement-stats", () => ({ bumpPostStat: vi.fn() }));

const { POST } = await import("./route");

const send = (body: Record<string, unknown>) =>
  POST(new Request("http://x/api/posts/p1/comments", { method: "POST", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: "p1" }),
  });

async function expectRefused(body: Record<string, unknown>, status: number, error: string) {
  const res = await send(body);
  expect(res.status).toBe(status);
  expect(await res.json()).toEqual({ error });
  expect(db.writes).toHaveLength(0);
}

beforeEach(() => {
  db = createFakeDb();
  db.rows.posts = [{ id: "p1", status: "PUBLISHED", authorId: "author", communityId: null }];
});

describe("which posts take comments", () => {
  it.each([
    ["DELETED", "Cannot comment on a deleted post"],
    ["HIDDEN", "Post is not available for commenting"],
    ["PENDING_REVIEW", "Post is not available for commenting"],
  ])("refuses a comment on a post with status %s", async (status, error) => {
    db.rows.posts = [{ id: "p1", status, authorId: "author", communityId: null }];
    await expectRefused({ body: "Hello" }, 400, error);
  });

  it("answers 404 for a post that does not exist", async () => {
    db.rows.posts = [];
    await expectRefused({ body: "Hello" }, 404, "Post or Reel not found");
  });

  it("refuses an empty comment and one over the limit", async () => {
    await expectRefused({ body: "   " }, 400, "Comment cannot be empty");
    const tooLong = "a".repeat(MAX_COMMENT_CHARS + 1);
    await expectRefused({ body: tooLong }, 400, `Comment cannot exceed ${MAX_COMMENT_CHARS} characters`);
  });
});

describe("the comment a reply answers", () => {
  const reply = { body: "I agree", parentId: "parent" };

  it("must exist", async () => {
    await expectRefused(reply, 404, "Parent comment not found");
  });

  it("must be under the same post", async () => {
    db.rows.comments = [{ id: "parent", postId: "other-post", authorId: "bob", status: "PUBLISHED" }];
    await expectRefused(reply, 400, "Parent comment does not belong to this post");
  });

  it("must not be deleted", async () => {
    db.rows.comments = [{ id: "parent", postId: "p1", authorId: "bob", status: "DELETED" }];
    await expectRefused(reply, 400, "Cannot reply to a deleted comment");
  });

  it("gets the reply and one more in its reply count", async () => {
    db.rows.comments = [{ id: "parent", postId: "p1", authorId: "bob", status: "PUBLISHED" }];
    const res = await send(reply);
    expect(res.status).toBe(201);
    const writes = db.writes.filter((w) => w.table === comments);
    expect(writes.map((w) => w.op)).toEqual(["insert", "update"]);
    expect(writes[0].data).toMatchObject({
      postId: "p1",
      parentId: "parent",
      authorId: "me",
      body: "I agree",
    });
    expect(writes[1].data).toHaveProperty("repliesCount");
  });
});
