import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
let profile = fakeProfile();
let authUser: { id: string } | null = null;
const createNotification = vi.fn(async () => true);
const notifyMentions = vi.fn(async () => {});
const isBlockedEitherWay = vi.fn(async () => false);
const viewerCanReadPost = vi.fn(async () => true);

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () => ({ ok: true, user: { id: "user-me" }, profile })),
}));
vi.mock("@/server/auth/trust-server", () => ({ requireCapability: vi.fn(async () => null) }));
vi.mock("@/server/platform/server-cache", () => ({ getCachedAuthUser: vi.fn(async () => authUser) }));
vi.mock("@/server/notifications/notifications", () => ({
  createNotification,
  notifyMentions,
  cleanNotificationSnippet: (t: string) => t,
}));
vi.mock("@/server/social/blocks", () => ({ isBlockedEitherWay }));
vi.mock("@/server/posts/post-visibility", () => ({ viewerCanReadPost }));
vi.mock("@/server/platform/background", () => ({ runInBackground: (p: Promise<unknown>) => p?.catch?.(() => {}) }));
vi.mock("@/server/streaks/streak-service", () => ({ recordStreakActivity: vi.fn(async () => {}) }));
vi.mock("@/server/recommendations/engagement-stats", () => ({ bumpPostStat: vi.fn() }));
const safetyStatus = { value: "PUBLISHED" };
vi.mock("@/server/moderation/rules", () => ({
  runSafetyCheck: vi.fn(() => ({ status: safetyStatus.value, riskScore: 0, blocked: false, messages: [] })),
}));

const { GET, POST } = await import("./route");

const params = { params: Promise.resolve({ id: "p1" }) };
const post = (overrides: Record<string, unknown> = {}) => ({
  id: "p1",
  authorId: "author",
  isAnonymous: false,
  pseudonym: null,
  status: "PUBLISHED",
  communityId: null,
  ...overrides,
});
const send = (body: Record<string, unknown>) =>
  POST(new Request("http://x/api/posts/p1/comments", { method: "POST", body: JSON.stringify(body) }), params);

beforeEach(() => {
  db = createFakeDb();
  profile = fakeProfile();
  authUser = null;
  createNotification.mockClear();
  notifyMentions.mockClear();
  isBlockedEitherWay.mockReset().mockResolvedValue(false);
  viewerCanReadPost.mockReset().mockResolvedValue(true);
  safetyStatus.value = "PUBLISHED";
});

describe("GET /api/posts/[id]/comments", () => {
  it("404s for a deleted post", async () => {
    db.rows.posts = [post({ status: "DELETED" })];
    db.rows.comments = [{ id: "c1" }];
    const res = await GET(new Request("http://x/api/posts/p1/comments"), params);
    expect(res.status).toBe(404);
  });

  it("404s for a hidden post when the viewer is a stranger", async () => {
    db.rows.posts = [post({ status: "HIDDEN" })];
    const res = await GET(new Request("http://x/api/posts/p1/comments"), params);
    expect(res.status).toBe(404);
  });

  it("shows a held post's comments to its author", async () => {
    authUser = { id: "user-author" };
    db.rows.userProfiles = [{ id: "author", role: "STUDENT" }];
    db.rows.posts = [post({ status: "PENDING_REVIEW" })];
    db.rows.comments = [{ id: "c1", isAnonymous: false, createdAt: new Date() }];
    const res = await GET(new Request("http://x/api/posts/p1/comments"), params);
    expect(res.status).toBe(200);
  });

  it("does not tell who wrote an anonymous comment, also when the row still holds the writer's id", async () => {
    db.rows.posts = [post()];
    const writer = { id: "prof_1", username: "realname", displayName: "Real Name", avatarUrl: "a.png" };
    db.rows.comments = [
      { id: "c1", isAnonymous: true, pseudonym: "anon_abc", authorId: "prof_1", author: writer, createdAt: new Date() },
    ];
    const res = await GET(new Request("http://x/api/posts/p1/comments"), params);
    const body = await res.text();
    expect(body).toContain("anon_abc");
    for (const leak of ["prof_1", "realname", "Real Name", "a.png"]) expect(body).not.toContain(leak);
  });
});

describe("POST /api/posts/[id]/comments", () => {
  it("404s when the viewer cannot read the post (private community)", async () => {
    db.rows.posts = [post({ communityId: "c1" })];
    viewerCanReadPost.mockResolvedValue(false);
    const res = await send({ body: "hi" });
    expect(res.status).toBe(404);
    expect(db.writes.filter((w) => w.op === "insert")).toHaveLength(0);
  });

  it("403s when the post's author and the commenter have a block", async () => {
    db.rows.posts = [post()];
    isBlockedEitherWay.mockResolvedValue(true);
    const res = await send({ body: "hi" });
    expect(res.status).toBe(403);
  });

  it("403s a reply to a comment by someone blocked", async () => {
    db.rows.posts = [post()];
    db.rows.comments = [{ id: "parent", postId: "p1", authorId: "blocked", status: "PUBLISHED" }];
    isBlockedEitherWay.mockImplementation(async (_a: string, b: string) => b === "blocked");
    const res = await send({ body: "hi", parentId: "parent" });
    expect(res.status).toBe(403);
  });

  it("rejects an image that was not uploaded through CampusLoop", async () => {
    db.rows.posts = [post()];
    const res = await send({ body: "look", imageUrl: "https://evil.example/x.png" });
    expect(res.status).toBe(400);
  });

  it("accepts an ImgBB image", async () => {
    db.rows.posts = [post()];
    const res = await send({ body: "look", imageUrl: "https://i.ibb.co/a/b.png" });
    expect(res.status).toBe(201);
  });

  it("rejects a replyToUserId that is not the parent comment's author", async () => {
    db.rows.posts = [post()];
    db.rows.comments = [{ id: "parent", postId: "p1", authorId: "bob", status: "PUBLISHED" }];
    const res = await send({ body: "hi", parentId: "parent", replyToUserId: "eve" });
    expect(res.status).toBe(400);
  });

  it("rejects a replyToUserId without a parent", async () => {
    db.rows.posts = [post()];
    const res = await send({ body: "hi", replyToUserId: "eve" });
    expect(res.status).toBe(400);
  });

  it("notifies the post author for a published comment", async () => {
    db.rows.posts = [post()];
    const res = await send({ body: "nice post" });
    expect(res.status).toBe(201);
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "author", type: "COMMENT", actorId: "me" })
    );
  });

  it("does not notify anyone about a comment held for review", async () => {
    db.rows.posts = [post()];
    safetyStatus.value = "PENDING_REVIEW";
    const res = await send({ body: "hey @someone" });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { status: string }).status).toBe("PENDING_REVIEW");
    expect(createNotification).not.toHaveBeenCalled();
    expect(notifyMentions).not.toHaveBeenCalled();
  });
  it("does not name the confessor when they reply on their own confession", async () => {
    db.rows.posts = [post({ type: "CONFESSION", authorId: "me" })];
    db.rows.comments = [{ id: "parent", postId: "p1", authorId: "bob", status: "PUBLISHED", isAnonymous: false }];
    const res = await send({ body: "thanks @bob", parentId: "parent" });
    expect(res.status).toBe(201);
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "bob", type: "REPLY", anonymous: true })
    );
    expect(notifyMentions).toHaveBeenCalledWith(expect.objectContaining({ anonymous: true }));
  });

  it("still names an ordinary commenter on someone else's confession", async () => {
    db.rows.posts = [post({ type: "CONFESSION", authorId: "author" })];
    const res = await send({ body: "same here" });
    expect(res.status).toBe(201);
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "author", type: "COMMENT", actorId: "me", anonymous: false })
    );
  });

  it("hides the actor of an anonymous comment", async () => {
    db.rows.posts = [post()];
    const res = await send({ body: "psst", isAnonymous: true });
    expect(res.status).toBe(201);
    expect(createNotification).toHaveBeenCalledWith(expect.objectContaining({ type: "COMMENT", anonymous: true }));
  });
});
