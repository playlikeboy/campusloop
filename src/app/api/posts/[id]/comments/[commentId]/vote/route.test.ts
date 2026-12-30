import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { comments, commentVotes, userProfiles } from "@/server/db/schema";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
const createNotification = vi.fn(async () => true);
const isBlockedEitherWay = vi.fn(async () => false);

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () => ({ ok: true, user: { id: "user-me" }, profile: fakeProfile() })),
}));
vi.mock("@/server/auth/trust-server", () => ({ requireCapability: vi.fn(async () => null) }));
vi.mock("@/server/notifications/notifications", () => ({
  createNotification,
  cleanNotificationSnippet: (text: string) => text,
}));
vi.mock("@/server/social/blocks", () => ({ isBlockedEitherWay }));

const { POST } = await import("./route");

const toggleLike = () =>
  POST(new Request("http://x/api/posts/p1/comments/c1/vote", { method: "POST" }), {
    params: Promise.resolve({ id: "p1", commentId: "c1" }),
  });

const comment = (overrides: Record<string, unknown> = {}) => ({
  id: "c1",
  postId: "p1",
  body: "Nice",
  authorId: "bob",
  isAnonymous: false,
  status: "PUBLISHED",
  likesCount: 5,
  ...overrides,
});

const writesTo = (table: unknown) => db.writes.filter((w) => w.table === table);
const likesCountSql = () => {
  const [write] = writesTo(comments);
  return new PgDialect().sqlToQuery((write.data as { likesCount: never }).likesCount).sql;
};

beforeEach(() => {
  db = createFakeDb();
  db.rows.posts = [{ status: "PUBLISHED", communityId: null }];
  db.rows.comments = [comment()];
  createNotification.mockClear();
  isBlockedEitherWay.mockReset().mockResolvedValue(false);
});

describe("which comments can be liked", () => {
  async function expectNotFound() {
    const res = await toggleLike();
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Comment not found" });
    expect(db.writes).toHaveLength(0);
  }

  it.each(["DELETED", "HIDDEN", "PENDING_REVIEW"])(
    "answers 404 for a comment with status %s",
    async (status) => {
      db.rows.comments = [comment({ status })];
      await expectNotFound();
    }
  );

  it("answers 404 for a comment that is under another post", async () => {
    // Comment c1 belongs to post p2, so only a lookup that ignores the post in the address finds it.
    db.query.comments.findFirst.mockImplementation(async ({ where }: { where: SQL }) =>
      new PgDialect().sqlToQuery(where).params.includes("p1") ? undefined : comment({ postId: "p2" })
    );
    await expectNotFound();
  });

  it("answers 404 when the post of the comment is no longer live", async () => {
    db.rows.posts = [{ status: "DELETED", communityId: null }];
    await expectNotFound();
  });

  it("answers 404 for a comment in a private community the student is not in", async () => {
    db.rows.posts = [{ status: "PUBLISHED", communityId: "club" }];
    db.rows.communities = [{ privacy: "PRIVATE", creatorId: "founder" }];
    await expectNotFound();
  });

  it("refuses a like when either student blocked the other", async () => {
    isBlockedEitherWay.mockResolvedValue(true);
    const res = await toggleLike();
    expect(res.status).toBe(403);
    expect(isBlockedEitherWay).toHaveBeenCalledWith("me", "bob");
    expect(db.writes).toHaveLength(0);
  });
});

describe("liking a comment", () => {
  it("counts the like in the database, gives the author one point and tells them", async () => {
    db.insertResults.push([{ id: "like-1" }]);
    db.updateResults.push([{ likesCount: 6 }]);
    const res = await toggleLike();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, hasLiked: true, likesCount: 6 });
    expect(writesTo(commentVotes)).toEqual([
      { op: "insert", table: commentVotes, data: { commentId: "c1", userId: "me" } },
    ]);
    expect(likesCountSql()).toContain('"likes_count" + 1');
    expect(writesTo(userProfiles)).toHaveLength(1);
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "bob", type: "LIKE", actorId: "me", referenceId: "p1" })
    );
  });

  it("counts two likes sent at the same time once, with one point and one notification", async () => {
    // The other request stored the like first, so this insert writes no row.
    db.insertResults.push([]);
    const res = await toggleLike();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, hasLiked: true, likesCount: 5 });
    expect(db.writes.map((w) => w.op)).toEqual(["insert"]);
    expect(createNotification).not.toHaveBeenCalled();
  });

  it("pays no point and sends no notification for a like on your own comment", async () => {
    db.rows.comments = [comment({ authorId: "me" })];
    db.insertResults.push([{ id: "like-1" }]);
    db.updateResults.push([{ likesCount: 6 }]);
    expect((await toggleLike()).status).toBe(200);
    expect(writesTo(userProfiles)).toHaveLength(0);
    expect(createNotification).not.toHaveBeenCalled();
  });
});

describe("taking a like back", () => {
  beforeEach(() => {
    db.rows.commentVotes = [{ id: "like-1", commentId: "c1", userId: "me" }];
  });

  it("removes one like and never counts below zero", async () => {
    db.deleteResults.push([{ id: "like-1" }]);
    db.updateResults.push([{ likesCount: 4 }]);
    const res = await toggleLike();
    expect(await res.json()).toEqual({ success: true, hasLiked: false, likesCount: 4 });
    expect(likesCountSql()).toMatch(/^GREATEST\(0, .*"likes_count" - 1\)$/);
  });

  it("does not count twice when two requests take the same like back", async () => {
    // The other request deleted the row first.
    db.deleteResults.push([]);
    const res = await toggleLike();
    expect(await res.json()).toEqual({ success: true, hasLiked: false, likesCount: 5 });
    expect(db.writes.map((w) => w.op)).toEqual(["delete"]);
  });
});
