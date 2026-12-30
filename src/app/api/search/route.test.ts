import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb } from "@/test/fake-db";

let db: FakeDb;
const formatApiFeedPosts = vi.fn(async (rows: unknown[]) => rows);

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/feed/feed", () => ({ formatApiFeedPosts }));
vi.mock("@/server/platform/platform-config", () => ({ getShowSeededPosts: vi.fn(async () => true) }));
vi.mock("@/server/search/search-history", () => ({ rememberSearch: vi.fn(async () => {}) }));

const { GET } = await import("./route");
const dialect = new PgDialect();

beforeEach(() => {
  db = createFakeDb();
  formatApiFeedPosts.mockClear();
});

describe("GET /api/search", () => {
  it("loads posts without every vote and comment, and takes totals from one aggregate query", async () => {
    db.rows.posts = [{ id: "p1", body: "exam tips", title: null, comments: [] }];
    db.selectResults.push([{ id: "p1", commentCount: 12, voteScore: 30 }]);
    await GET(new Request("http://x/api/search?q=exam&type=POSTS"));

    const opts = db.query.posts.findMany.mock.calls[0][0] as { with: Record<string, unknown> };
    expect(opts.with.votes).toBeUndefined();
    expect((opts.with.comments as { limit: number }).limit).toBe(1);

    const [rows] = formatApiFeedPosts.mock.calls[0] as unknown as [{ _counts: unknown }[]];
    expect(rows[0]._counts).toEqual({ commentCount: 12, voteScore: 30 });
  });

  it("only lists PUBLIC communities to a signed-out searcher", async () => {
    await GET(new Request("http://x/api/search?q=club&type=COMMUNITIES"));
    const opts = db.query.communities.findMany.mock.calls[0][0] as { where: SQL };
    const { sql, params } = dialect.sqlToQuery(opts.where);
    expect(sql).toContain('"privacy" = $');
    expect(params).toContain("PUBLIC");
    expect(params).not.toContain("UNLISTED");
  });
  it("never returns the author of a confession, even a named one", async () => {
    db.rows.posts = [
      {
        id: "c1",
        type: "CONFESSION",
        isAnonymous: false,
        authorId: "prof_real",
        author: { id: "prof_real", username: "realname", displayName: "Real Name" },
        pseudonym: "anon_abc",
        body: "my exam confession",
        title: null,
        comments: [],
      },
    ];
    const res = await GET(new Request("http://x/api/search?q=exam&type=POSTS"));
    const json = (await res.json()) as { posts: Record<string, unknown>[]; results: { subtitle: string }[] };
    expect(json.posts[0]).toMatchObject({ author: null, authorId: null, pseudonym: null, isAnonymous: true });
    expect(json.results[0].subtitle).toBe("Anonymous confession");
    expect(JSON.stringify(json)).not.toContain("Real Name");
    expect(JSON.stringify(json)).not.toContain("prof_real");
  });
});
