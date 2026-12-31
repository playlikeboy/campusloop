import { beforeEach, expect, test, vi } from "vitest";

let comment: Record<string, unknown>;
vi.mock("@/server/db", () => ({ getDb: () => ({}) }));
vi.mock("@/server/posts/post-visibility", () => ({ viewerCanReadPost: vi.fn(async () => true) }));
vi.mock("@/server/platform/server-cache", () => ({
  getCachedAuthUser: vi.fn(async () => null),
  getCachedUserProfile: vi.fn(async () => null),
  getCachedCommentDetail: vi.fn(async () => comment),
}));
vi.mock("@/features/posts/components/comment-permalink-view", () => ({ CommentPermalinkView: () => null }));
vi.mock("@/features/posts/components/parent-post-context-card", () => ({ ParentPostContextCard: () => null }));

const { default: CommentPermalinkPage } = await import("./page");

const writer = { id: "prof_1", username: "realname", displayName: "Real Name", avatarUrl: "a.png" };
const row = (more: Record<string, unknown>) => ({
  id: "c1",
  postId: "p1",
  status: "PUBLISHED",
  body: "me too",
  createdAt: new Date(0),
  authorId: "prof_1",
  author: writer,
  ...more,
});
/** Everything the page sends to the browser, without the components themselves. */
const page = async () =>
  JSON.stringify(
    await CommentPermalinkPage({ params: Promise.resolve({ id: "p1", commentId: "c1" }) }),
    (key, value) => (key === "type" && typeof value !== "string" ? undefined : value)
  );

beforeEach(() => {
  const post = {
    id: "p1",
    type: "NORMAL",
    status: "PUBLISHED",
    body: "Is the mess food worse this week?",
    isAnonymous: false,
    authorId: "author",
    author: { id: "author", username: "asker", displayName: "Asker" },
    comments: [{ id: "c1" }],
    createdAt: new Date(0),
  };
  comment = row({ isAnonymous: true, pseudonym: "anon_abc", post, replies: [] });
});

test("the page of an anonymous comment does not tell who wrote it or an anonymous reply", async () => {
  comment = { ...comment, replies: [row({ id: "r1", isAnonymous: true, pseudonym: "anon_def" })] };
  const sent = await page();
  expect(sent).toContain("anon_abc");
  expect(sent).toContain("anon_def");
  for (const leak of ["prof_1", "realname", "Real Name", "a.png"]) expect(sent).not.toContain(leak);
});

test("the page of a named comment names its writer and leaves the handle out", async () => {
  comment = { ...comment, isAnonymous: false };
  const sent = await page();
  expect(sent).toContain("realname");
  expect(sent).not.toContain("anon_abc");
});
