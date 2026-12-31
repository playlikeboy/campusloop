import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

const where = vi.fn();
const rows: Record<string, unknown>[] = [];
/** Every step of the query answers with the same thing; the last one gives the rows. */
const query: Record<string, unknown> = {};
for (const step of ["from", "innerJoin", "leftJoin", "orderBy"]) query[step] = () => query;
query.where = (condition: SQL) => {
  where(condition);
  return query;
};
query.limit = async () => rows;

vi.mock("@/server/db", () => ({
  getDb: () => ({ select: () => query, query: { userProfiles: { findFirst: vi.fn() } } }),
}));

const { GET } = await import("./route");

describe("the announcement above the feed", () => {
  it("only comes from staff or from CampusLoop, and never from a club or from someone anonymous", async () => {
    const res = await GET(new NextRequest("http://x/api/broadcasts/active?scope=GLOBAL"));
    expect(await res.json()).toEqual({ success: true, broadcast: null });
    const { sql, params } = new PgDialect().sqlToQuery(where.mock.calls[0][0] as SQL);
    expect(sql).toContain('"user_profiles"."role" = ');
    expect(sql).toContain('"posts"."community_id" is null');
    expect(params).toEqual(expect.arrayContaining(["ADMIN", "campusloop", "PUBLISHED", false]));
  });
});
