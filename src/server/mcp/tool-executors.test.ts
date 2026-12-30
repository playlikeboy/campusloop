import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";
import type { McpContext } from "@/lib/mcp/types";

let db: FakeDb;
vi.mock("@/server/db", () => ({ getDb: () => db }));

const { MCP_TOOL_EXECUTORS } = await import("./tool-executors");

const context = {
  userId: "me",
  institutionId: "inst",
  institutionName: "BIT",
  user: fakeProfile(),
} as unknown as McpContext;

const namedConfession = {
  id: "c1",
  type: "CONFESSION",
  isAnonymous: false,
  authorId: "prof_real",
  author: { id: "prof_real", username: "realname", displayName: "Real Name" },
  pseudonym: "anon_abc",
  title: null,
  body: "exam confession",
  status: "PUBLISHED",
  institution: { id: "inst", name: "BIT" },
  community: null,
  votes: [],
  comments: [],
  pollOptions: [],
  createdAt: new Date(),
};

beforeEach(() => {
  db = createFakeDb();
});

describe("MCP tools keep confessions anonymous", () => {
  it("campusloop_get_feed", async () => {
    db.rows.posts = [namedConfession];
    const out = await MCP_TOOL_EXECUTORS.campusloop_get_feed(context, {});
    expect(JSON.stringify(out)).not.toContain("Real Name");
    expect(JSON.stringify(out)).not.toContain("anon_abc");
  });

  it("campusloop_search_posts", async () => {
    db.rows.posts = [namedConfession];
    const out = (await MCP_TOOL_EXECUTORS.campusloop_search_posts(context, { query: "exam" })) as {
      results: { author: string }[];
    };
    expect(out.results[0].author).toBe("Anonymous");
  });

  it("campusloop_get_post_details hides the confessor and its commenters", async () => {
    db.rows.posts = [namedConfession];
    db.rows.comments = [
      { id: "k1", body: "me again", isAnonymous: false, author: { displayName: "Real Name" }, createdAt: new Date() },
    ];
    const out = await MCP_TOOL_EXECUTORS.campusloop_get_post_details(context, { postId: "c1" });
    expect(out).toMatchObject({ isAnonymous: true, author: null, pseudonym: "Anonymous" });
    expect(JSON.stringify(out)).not.toContain("Real Name");
  });
});
