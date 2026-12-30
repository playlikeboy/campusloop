import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb } from "@/test/fake-db";

let db: FakeDb;
vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/platform/server-cache", () => ({
  getCachedAuthUser: vi.fn(async () => null),
  getCachedUserProfile: vi.fn(async () => null),
}));
vi.mock("@/features/communities/components/communities-index-client", () => ({ CommunitiesIndexClient: () => null }));

const { default: CommunitiesPage } = await import("./page");

/** Everything the page sends to a visitor who is not signed in. */
const sentToVisitor = async (query: Record<string, string> = {}) =>
  JSON.stringify(await CommunitiesPage({ searchParams: Promise.resolve(query) }));

beforeEach(() => {
  db = createFakeDb();
});

describe("the list of clubs", () => {
  it("loads counts, never the member rows or the invite code", async () => {
    db.rows.communities = [{ id: "club", name: "Chess", privacy: "PRIVATE", activeMembersCount: 7 }];
    db.selectResults.push([{ value: 1 }]);

    expect(await sentToVisitor()).toContain('"activeMembersCount":7');
    const [query] = db.query.communities.findMany.mock.calls[0] as [Record<string, object>];
    expect(query.with).not.toHaveProperty("members");
    expect(query.columns).toEqual({ inviteCode: false });
  });
});

describe("the posts of all clubs", () => {
  beforeEach(() => {
    db.selectResults.push([{ value: 0 }], [], [], [{ value: 1 }]);
    db.rows.posts = [
      { id: "p1", isAnonymous: true, authorId: "hidden-author", author: { displayName: "hidden-author" }, votes: [] },
    ];
  });

  it("leave out the posts of clubs the visitor may not read", async () => {
    await sentToVisitor({ tab: "feed" });
    const [{ where }] = db.query.posts.findMany.mock.calls[0] as [{ where: SQL }];
    expect(new PgDialect().sqlToQuery(where).sql).toContain("vis_c.privacy = 'PUBLIC'");
  });

  it("do not name the author of an anonymous post", async () => {
    expect(await sentToVisitor({ tab: "feed" })).not.toContain("hidden-author");
  });
});
