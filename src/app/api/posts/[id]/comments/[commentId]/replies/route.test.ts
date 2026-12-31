import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb } from "@/test/fake-db";

let db: FakeDb;
const viewerCanReadPost = vi.fn(async () => true);
vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/platform/server-cache", () => ({ getCachedAuthUser: vi.fn(async () => null) }));
vi.mock("@/server/posts/post-visibility", () => ({ viewerCanReadPost }));

const { GET } = await import("./route");

const ask = () =>
  GET(new Request("http://x/api/posts/p1/comments/c1/replies"), {
    params: Promise.resolve({ id: "p1", commentId: "c1" }),
  });
const writer = { id: "prof_1", username: "realname", displayName: "Real Name", avatarUrl: "a.png" };
const reply = (more: Record<string, unknown>) => ({
  id: "r1",
  body: "same here",
  authorId: "prof_1",
  author: writer,
  createdAt: new Date(),
  ...more,
});

beforeEach(() => {
  db = createFakeDb();
  db.rows.posts = [{ status: "PUBLISHED", communityId: null, authorId: "author" }];
  viewerCanReadPost.mockReset().mockResolvedValue(true);
});

describe("GET replies", () => {
  it("does not tell who wrote an anonymous reply", async () => {
    db.rows.comments = [reply({ isAnonymous: true, pseudonym: "anon_abc" })];
    const body = await (await ask()).text();
    expect(body).toContain("anon_abc");
    for (const leak of ["prof_1", "realname", "Real Name", "a.png"]) expect(body).not.toContain(leak);
  });

  it("does not tie a named reply to an anonymous handle", async () => {
    db.rows.comments = [reply({ isAnonymous: false, pseudonym: "anon_abc" })];
    const body = await (await ask()).text();
    expect(body).toContain("realname");
    expect(body).not.toContain("anon_abc");
  });

  it("404s below a hidden post and in a private community", async () => {
    db.rows.comments = [reply({ isAnonymous: false })];
    db.rows.posts = [{ status: "HIDDEN", communityId: null, authorId: "author" }];
    expect((await ask()).status).toBe(404);
    db.rows.posts = [{ status: "PUBLISHED", communityId: "club", authorId: "author" }];
    viewerCanReadPost.mockResolvedValue(false);
    expect((await ask()).status).toBe(404);
  });
});
