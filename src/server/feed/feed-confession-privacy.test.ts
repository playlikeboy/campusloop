import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

// formatApiFeedPosts is the last step before /api/feed sends JSON, so this is
// what the Confessions page receives.
const repostOriginals: unknown[] = [];
const findOriginals = vi.fn(async (_query: { where: SQL }) => repostOriginals);
vi.mock("@/server/db", () => ({
  getDb: () => ({
    query: {
      externalPosts: { findMany: vi.fn(async () => []) },
      posts: { findMany: findOriginals },
    },
  }),
}));
vi.mock("./feed-social-context", () => ({
  loadFollowedPostActivity: vi.fn(async () => new Map([["p1", { actor: "friend" }]])),
}));

const { formatApiFeedPosts } = await import("./feed");
const { sanitizeAnonRow } = await import("@/server/posts/anonymity");

const author = { id: "prof_1", username: "realname", displayName: "Real Name", avatarUrl: "a.png", isCollegeVerified: true };

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: "p1",
    type: "CONFESSION",
    body: "a confession",
    isAnonymous: false,
    pseudonym: "anon_abc",
    authorId: "prof_1",
    author,
    repostOfId: null,
    institution: { id: "i1", name: "Birla Institute of Technology, Mesra" },
    createdAt: new Date(),
    votes: [],
    comments: [],
    pollOptions: null,
    ...overrides,
  };
}

beforeEach(() => {
  repostOriginals.length = 0;
});

describe("formatApiFeedPosts on confessions", () => {
  it("never sends author identity for a named confession", async () => {
    // biome-ignore lint/suspicious/noExplicitAny: test fixture for a wide hydrated type
    const [out] = (await formatApiFeedPosts([row()] as any, "viewer_1")) as any[];
    expect(out.isAnonymous).toBe(true);
    expect(out.author).toBeUndefined();
    expect(out.authorId).toBeNull();
    expect(out.pseudonym).toBeNull();
    expect(out.socialContext).toBeNull();
    const json = JSON.stringify(out);
    for (const leak of ["prof_1", "realname", "Real Name", "a.png", "anon_abc"]) {
      expect(json).not.toContain(leak);
    }
  });

  it("strips the reposter and the original author from a confession repost", async () => {
    repostOriginals.push(row({ id: "orig", authorId: "prof_2", author: { ...author, id: "prof_2", username: "original" } }));
    // biome-ignore lint/suspicious/noExplicitAny: test fixture for a wide hydrated type
    const [out] = (await formatApiFeedPosts([row({ repostOfId: "orig" })] as any, null)) as any[];
    const json = JSON.stringify(out);
    for (const leak of ["prof_1", "prof_2", "realname", "original"]) {
      expect(json).not.toContain(leak);
    }
  });

  it("does not name the top commenter on a confession", async () => {
    const comment = { id: "c1", body: "me too", status: "PUBLISHED", isAnonymous: false, author, createdAt: new Date() };
    // biome-ignore lint/suspicious/noExplicitAny: test fixture for a wide hydrated type
    const [out] = (await formatApiFeedPosts([row({ comments: [comment] })] as any, null)) as any[];
    expect(out.topComment.author).toBeNull();
    expect(out.topComment.isAnonymous).toBe(true);
  });

  it("keeps the author of a named regular post", async () => {
    // biome-ignore lint/suspicious/noExplicitAny: test fixture for a wide hydrated type
    const [out] = (await formatApiFeedPosts([row({ type: "NORMAL" })] as any, null)) as any[];
    expect(out.author.username).toBe("realname");
    expect(out.isAnonymous).toBe(false);
  });
});

describe("the original inside a repost", () => {
  it("is quoted only while it is published and its community is open to the reader", async () => {
    // biome-ignore lint/suspicious/noExplicitAny: test fixture for a wide hydrated type
    await formatApiFeedPosts([row({ type: "NORMAL", repostOfId: "orig" })] as any, "viewer_1");
    const { sql, params } = new PgDialect().sqlToQuery(findOriginals.mock.lastCall![0].where);
    expect(sql).toContain('"posts"."status" = ');
    expect(params).toContain("PUBLISHED");
    expect(sql).toContain("vis_c.privacy <> 'PRIVATE'");
    expect(params).toContain("viewer_1");
  });
});

describe("sanitizeAnonRow on confessions", () => {
  it("removes the author of a named confession (post page and college page path)", () => {
    const safe = sanitizeAnonRow(row());
    expect(safe.author).toBeNull();
    expect(safe.authorId).toBeNull();
    expect(safe.isAnonymous).toBe(true);
    expect(safe.pseudonym).toBeNull();
  });
});
