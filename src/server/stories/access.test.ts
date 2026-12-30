import { beforeEach, describe, expect, it, vi } from "vitest";
import { storyHighlights, storyLikes } from "@/server/db/schema";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
let blocked = false;
let signedIn = true;

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/social/blocks", () => ({ isBlockedEitherWay: vi.fn(async () => blocked) }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () =>
    signedIn
      ? { ok: true, user: { id: "user-me" }, profile: fakeProfile({ status: "ACTIVE" }) }
      : { ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) }
  ),
}));
vi.mock("@/server/auth/trust-server", () => ({ requireCapability: vi.fn(async () => null) }));
vi.mock("@/server/notifications/notifications", () => ({ createNotification: vi.fn(async () => undefined) }));

const { canViewStoriesOf } = await import("./access");
const like = await import("@/app/api/stories/[id]/like/route");
const highlights = await import("@/app/api/highlights/route");
const highlight = await import("@/app/api/highlights/[id]/route");

const ctx = { params: Promise.resolve({ id: "s1" }) };
const req = (url = "http://x/api") => new Request(url);
const post = (body: unknown) => new Request("http://x/api", { method: "POST", body: JSON.stringify(body) });

const author = { id: "them", status: "ACTIVE" };
const story = { id: "s1", userId: "them", deletedAt: null, mediaUrl: null, user: author };

beforeEach(() => {
  db = createFakeDb();
  blocked = false;
  signedIn = true;
});

describe("canViewStoriesOf", () => {
  it("allows an active author with no block", async () => {
    expect(await canViewStoriesOf("me", author)).toBe(true);
  });

  it("refuses when either person has blocked the other", async () => {
    blocked = true;
    expect(await canViewStoriesOf("me", author)).toBe(false);
  });

  it.each(["SUSPENDED", "BANNED"])("refuses a %s author", async (status) => {
    expect(await canViewStoriesOf("me", { id: "them", status })).toBe(false);
  });

  it("always allows your own", async () => {
    expect(await canViewStoriesOf("me", { id: "me", status: "SUSPENDED" })).toBe(true);
  });
});

describe("POST /api/stories/[id]/like", () => {
  it("likes a story you may see", async () => {
    db.rows.stories = [story];
    expect((await like.POST(req(), ctx)).status).toBe(200);
    expect(db.writes.map((w) => w.table)).toEqual([storyLikes]);
  });

  it("answers 404 and writes nothing after a block", async () => {
    blocked = true;
    db.rows.stories = [story];
    expect((await like.POST(req(), ctx)).status).toBe(404);
    expect(db.writes).toHaveLength(0);
  });

  it("answers 404 when the author's account is not active", async () => {
    db.rows.stories = [{ ...story, user: { id: "them", status: "BANNED" } }];
    expect((await like.POST(req(), ctx)).status).toBe(404);
  });

  it("still takes your own like back after a block", async () => {
    blocked = true;
    db.rows.stories = [story];
    db.rows.storyLikes = [{ id: "l1" }];
    const res = await like.POST(req(), ctx);
    expect(await res.json()).toMatchObject({ liked: false });
    expect(db.writes.map((w) => w.op)).toEqual(["delete"]);
  });
});

describe("GET /api/stories/[id]/like", () => {
  it("gives the author the people who liked it", async () => {
    db.rows.stories = [{ userId: "me", deletedAt: null }];
    const liker = { id: "p1", displayName: "Asha", username: "asha", avatarUrl: null };
    db.selectResults.push([liker]);
    const res = await like.GET(req(), ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ likers: [liker] });
  });

  it("refuses everyone else without running the query", async () => {
    db.rows.stories = [{ userId: "them", deletedAt: null }];
    expect((await like.GET(req(), ctx)).status).toBe(403);
    expect(db.select).not.toHaveBeenCalled();
  });

  it("answers 404 for a deleted or missing story", async () => {
    expect((await like.GET(req(), ctx)).status).toBe(404);
    db.rows.stories = [{ userId: "me", deletedAt: new Date() }];
    expect((await like.GET(req(), ctx)).status).toBe(404);
  });
});

describe("highlights", () => {
  const saved = { id: "h1", title: "Fest", coverUrl: null, storyIds: ["s1"], createdAt: new Date(), user: author };

  it("need a signed-in member", async () => {
    signedIn = false;
    expect((await highlights.GET(req("http://x/api/highlights?userId=them"))).status).toBe(401);
    expect((await highlight.GET(req(), ctx)).status).toBe(401);
  });

  it("send a like count and whether you liked it, never who did", async () => {
    db.rows.userProfiles = [author];
    db.rows.storyHighlights = [saved];
    db.rows.stories = [story];
    const summary = { storyId: "s1", likesCount: 4, hasLiked: true };
    db.selectResults.push([summary], [summary]);

    const [entry] = await (await highlights.GET(req("http://x/api/highlights?userId=them"))).json();
    const single = await (await highlight.GET(req(), ctx)).json();
    for (const shown of [entry.stories[0], single.stories[0]]) {
      expect(shown).toMatchObject({ id: "s1", likesCount: 4, hasLiked: true });
      expect(shown).not.toHaveProperty("likes");
    }
  });

  it("are empty or missing after a block, without saying why", async () => {
    blocked = true;
    db.rows.userProfiles = [author];
    db.rows.storyHighlights = [saved];
    const list = await highlights.GET(req("http://x/api/highlights?userId=them"));
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual([]);
    expect((await highlight.GET(req(), ctx)).status).toBe(404);
  });

  it("refuse a cover from another site", async () => {
    const res = await highlights.POST(
      post({ title: "Fest", coverUrl: "https://tracker.example/pixel.png", storyIds: ["s1"] })
    );
    expect(res.status).toBe(400);
    expect(db.writes).toHaveLength(0);
  });

  it("can be created without a cover", async () => {
    db.rows.stories = [{ id: "s1", userId: "me" }];
    const res = await highlights.POST(post({ title: "Fest", storyIds: ["s1"] }));
    expect(res.status).toBe(200);
    expect(db.writes.map((w) => w.table)).toEqual([storyHighlights]);
  });
});
