import { beforeEach, expect, test, vi } from "vitest";
import { createFakeDb, type FakeDb } from "@/test/fake-db";

let db: FakeDb;
const viewerCanReadPost = vi.fn(async () => true);
vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/platform/server-cache", () => ({ getCachedAuthUser: vi.fn(async () => null) }));
vi.mock("@/server/posts/post-visibility", () => ({ viewerCanReadPost }));

const { GET } = await import("./route");

const ask = () => GET(new Request("http://x/api/posts/p1/likes"), { params: Promise.resolve({ id: "p1" }) });
const fan = { id: "f1", username: "fan", displayName: "Fan", points: 3, likedAt: new Date() };

beforeEach(() => {
  db = createFakeDb();
  db.selectResults.push([fan], [{ count: 1 }]);
  viewerCanReadPost.mockReset().mockResolvedValue(true);
});

test("everyone sees who liked a public post", async () => {
  db.rows.posts = [{ status: "PUBLISHED", communityId: null, authorId: "author" }];
  const response = await ask();
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ likesCount: 1, users: [{ username: "fan" }] });
});

test("nobody else sees who liked a hidden post or a post of a private community", async () => {
  db.rows.posts = [{ status: "HIDDEN", communityId: null, authorId: "author" }];
  expect((await ask()).status).toBe(404);
  db.rows.posts = [{ status: "PUBLISHED", communityId: "club", authorId: "author" }];
  viewerCanReadPost.mockResolvedValue(false);
  expect((await ask()).status).toBe(404);
});
