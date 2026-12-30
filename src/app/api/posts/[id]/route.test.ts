import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
let profile = fakeProfile();
const awardPoints = vi.fn(async () => ({ credited: -5 }));

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () => ({ ok: true, user: { id: "user-me" }, profile })),
}));
vi.mock("@/server/qdrant/indexer", () => ({ indexPostVector: vi.fn(async () => {}) }));
vi.mock("@/server/platform/server-cache", () => ({ getCachedAuthUser: vi.fn(async () => null) }));
vi.mock("@/server/social/gamification-server", () => ({ awardPoints }));

const { GET, PATCH, DELETE } = await import("./route");

const params = (id = "p1") => ({ params: Promise.resolve({ id }) });
const patch = (body: unknown) =>
  PATCH(new Request("http://x/api/posts/p1", { method: "PATCH", body: JSON.stringify(body) }), params());

function post(overrides: Record<string, unknown> = {}) {
  return {
    id: "p1",
    authorId: "me",
    isAnonymous: false,
    pseudonym: null,
    status: "PUBLISHED",
    scope: "CAMPUS",
    title: null,
    body: "old",
    communityId: null,
    type: "NORMAL",
    institutionId: "inst-1",
    ...overrides,
  };
}

beforeEach(() => {
  db = createFakeDb();
  profile = fakeProfile();
  awardPoints.mockClear();
});

describe("PATCH /api/posts/[id]", () => {
  it("keeps a held post held instead of republishing it", async () => {
    db.rows.posts = [post({ status: "PENDING_REVIEW" })];
    const res = await patch({ body: "a clean edit" });
    expect(res.status).toBe(200);
    const update = db.writes.find((w) => w.op === "update");
    expect((update?.data as { status: string }).status).toBe("PENDING_REVIEW");
  });

  it("keeps an archived post archived", async () => {
    db.rows.posts = [post({ status: "ARCHIVED" })];
    await patch({ body: "a clean edit" });
    const update = db.writes.find((w) => w.op === "update");
    expect((update?.data as { status: string }).status).toBe("ARCHIVED");
  });

  it("refuses to edit a post moderators hid (403)", async () => {
    db.rows.posts = [post({ status: "HIDDEN" })];
    const res = await patch({ body: "let me back in" });
    expect(res.status).toBe(403);
    expect(db.writes).toHaveLength(0);
  });

  it("rejects an unknown scope with 400, not 500", async () => {
    db.rows.posts = [post()];
    const res = await patch({ body: "hello", scope: "MARS" });
    expect(res.status).toBe(400);
    expect(db.writes).toHaveLength(0);
  });

  it("applies a valid scope change", async () => {
    db.rows.posts = [post()];
    await patch({ body: "hello", scope: "INDIA" });
    const update = db.writes.find((w) => w.op === "update");
    expect((update?.data as { scope: string; status: string }).scope).toBe("INDIA");
    expect((update?.data as { status: string }).status).toBe("PUBLISHED");
  });
});

describe("DELETE /api/posts/[id]", () => {
  it("takes back the author's and the community's post points", async () => {
    db.rows.posts = [post({ communityId: "c1" })];
    db.updateResults.push([{ id: "p1" }]);
    const res = await DELETE(new Request("http://x", { method: "DELETE" }), params());
    expect(res.status).toBe(200);
    expect(awardPoints).toHaveBeenCalledWith("me", -5, "DELETE_POST", { bypassCaps: true });
    // posts status update + communities points update
    expect(db.writes.filter((w) => w.op === "update")).toHaveLength(2);
  });

  it("does not reverse points twice for an already deleted post", async () => {
    db.rows.posts = [post({ status: "DELETED" })];
    const res = await DELETE(new Request("http://x", { method: "DELETE" }), params());
    expect(res.status).toBe(200);
    expect(awardPoints).not.toHaveBeenCalled();
    expect(db.writes).toHaveLength(0);
  });

  it("does not reverse points when a racing delete already flipped the status", async () => {
    db.rows.posts = [post()];
    db.updateResults.push([]);
    await DELETE(new Request("http://x", { method: "DELETE" }), params());
    expect(awardPoints).not.toHaveBeenCalled();
  });

  it("refuses someone else's post", async () => {
    db.rows.posts = [post({ authorId: "other" })];
    const res = await DELETE(new Request("http://x", { method: "DELETE" }), params());
    expect(res.status).toBe(403);
  });
});

describe("GET /api/posts/[id]", () => {
  it("returns SQL totals, not the length of the capped comment page", async () => {
    db.rows.posts = [post()];
    db.rows.comments = [
      { id: "c1", postId: "p1", body: "a", isAnonymous: false, author: null, createdAt: new Date() },
      { id: "c2", postId: "p1", body: "b", isAnonymous: false, author: null, createdAt: new Date() },
    ];
    db.selectResults.push([{ up: 7, down: 2 }], [{ count: 250 }]);
    const res = await GET(new Request("http://x/api/posts/p1"), params());
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.upvotesCount).toBe(7);
    expect(body.downvotesCount).toBe(2);
    expect(body.votesCount).toBe(5);
    expect(body.commentsCount).toBe(250);
    expect((body.comments as unknown[]).length).toBe(2);
    expect(db.query.votes.findMany).not.toHaveBeenCalled();
  });
});

describe("GET /api/posts/[id] on a confession", () => {
  const author = { id: "me", username: "realname", displayName: "Real Name", avatarUrl: "a.png" };

  it("never sends the author of a named confession (a repost or an older row)", async () => {
    db.rows.posts = [post({ type: "CONFESSION", isAnonymous: false, author, pseudonym: "anon_abc" })];
    db.selectResults.push([{ up: 0, down: 0 }], [{ count: 0 }]);
    const res = await GET(new Request("http://x/api/posts/p1"), params());
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.author).toBeNull();
    expect(body.authorId).toBeNull();
    expect(body.isAnonymous).toBe(true);
    expect(body.pseudonym).toBeNull();
    expect(JSON.stringify(body)).not.toContain("realname");
  });

  it("still names the author of a regular post", async () => {
    db.rows.posts = [post({ author })];
    db.selectResults.push([{ up: 0, down: 0 }], [{ count: 0 }]);
    const res = await GET(new Request("http://x/api/posts/p1"), params());
    const body = (await res.json()) as { author: { username: string } | null };
    expect(body.author?.username).toBe("realname");
  });
});
