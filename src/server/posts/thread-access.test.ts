import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb } from "@/test/fake-db";

const getCachedAuthUser = vi.fn(async (): Promise<{ id: string } | null> => null);
const viewerCanReadPost = vi.fn(async () => true);
vi.mock("@/server/platform/server-cache", () => ({ getCachedAuthUser }));
vi.mock("@/server/posts/post-visibility", () => ({ viewerCanReadPost }));

const { canReadThread, getThreadViewer } = await import("./thread-access");

let db: FakeDb;
const member = { id: "me", role: "STUDENT" };
const canRead = (viewer: typeof member | null) => canReadThread(db as never, "p1", viewer);

beforeEach(() => {
  db = createFakeDb();
  getCachedAuthUser.mockReset().mockResolvedValue(null);
  viewerCanReadPost.mockReset().mockResolvedValue(true);
});

describe("getThreadViewer", () => {
  it("is nobody for a guest, for an account without a profile and when the session cannot be read", async () => {
    expect(await getThreadViewer(db as never)).toBeNull();
    getCachedAuthUser.mockResolvedValue({ id: "user-me" });
    expect(await getThreadViewer(db as never)).toBeNull();
    getCachedAuthUser.mockRejectedValue(new Error("no session"));
    expect(await getThreadViewer(db as never)).toBeNull();
  });

  it("is the member who is signed in", async () => {
    getCachedAuthUser.mockResolvedValue({ id: "user-me" });
    db.rows.userProfiles = [{ id: "me", role: "MODERATOR" }];
    expect(await getThreadViewer(db as never)).toEqual({ id: "me", role: "MODERATOR" });
  });
});

describe("canReadThread", () => {
  it("opens the thread of a public post to everyone", async () => {
    db.rows.posts = [{ status: "PUBLISHED", communityId: null, authorId: "author" }];
    expect(await canRead(null)).toBe(true);
    expect(await canRead(member)).toBe(true);
  });

  it.each(["HIDDEN", "PENDING_REVIEW", "ARCHIVED"])("keeps the thread of a post that is %s to its author and staff", async (status) => {
    db.rows.posts = [{ status, communityId: null, authorId: "me" }];
    expect(await canRead(null)).toBe(false);
    expect(await canRead({ id: "stranger", role: "STUDENT" })).toBe(false);
    expect(await canRead(member)).toBe(true);
    expect(await canRead({ id: "staff", role: "MODERATOR" })).toBe(true);
  });

  it("keeps the thread of a private community to its members and staff", async () => {
    db.rows.posts = [{ status: "PUBLISHED", communityId: "club", authorId: "author" }];
    viewerCanReadPost.mockResolvedValue(false);
    expect(await canRead(null)).toBe(false);
    expect(await canRead(member)).toBe(false);
    expect(await canRead({ id: "staff", role: "ADMIN" })).toBe(true);
  });

  it("never opens the thread of a deleted post, and lets the id of a reel pass", async () => {
    db.rows.posts = [{ status: "DELETED", communityId: null, authorId: "me" }];
    expect(await canRead({ id: "staff", role: "ADMIN" })).toBe(false);
    db.rows.posts = [];
    expect(await canRead(null)).toBe(true);
  });
});
