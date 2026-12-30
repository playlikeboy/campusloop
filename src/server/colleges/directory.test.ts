import { drizzle } from "drizzle-orm/pg-proxy";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/server/db/schema";

/** Records the SQL each loader sends and answers with fixed rows. No database is involved. */
const fake = vi.hoisted(() => ({ queries: [] as { sql: string; params: unknown[] }[], rows: [] as unknown[][] }));

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/server/db", () => ({
  getDb: () =>
    drizzle(
      async (sql, params) => {
        fake.queries.push({ sql, params });
        return { rows: fake.rows };
      },
      { schema }
    ),
}));

import { getCollegeDirectoryPage, listStatePages } from "./directory";

beforeEach(() => {
  fake.queries = [];
  fake.rows = [];
});

describe("getCollegeDirectoryPage", () => {
  it("applies the state and the country together, to the count and to the list", async () => {
    await getCollegeDirectoryPage({ state: "Punjab", country: "pk" });
    expect(fake.queries).toHaveLength(2);
    for (const { sql, params } of fake.queries) {
      const where = sql.slice(sql.indexOf(" where "));
      expect(where).toMatch(/"slug" <> \$\d+ and .*"state" = \$\d+ and .*"country_code" = \$\d+/);
      expect(params).toEqual(expect.arrayContaining(["viewer-hub", "Punjab", "PK"]));
    }
  });

  it("filters by state alone when no country is given", async () => {
    await getCollegeDirectoryPage({ state: "Delhi" });
    expect(fake.queries[0].sql).not.toContain('"country_code" =');
  });
});

describe("listStatePages", () => {
  it("groups once, over large countries outside India, and skips missing states", async () => {
    fake.rows = [["US", "Pennsylvania", 32]];
    await expect(listStatePages()).resolves.toEqual([{ country: "US", state: "Pennsylvania", colleges: 32 }]);
    expect(fake.queries).toHaveLength(1);
    const [{ sql, params }] = fake.queries;
    expect(sql).toContain("not in ('', 'null')");
    expect(sql).toMatch(/"country_code" in \(select .* having count\(\*\) >= \$\d+\)/);
    expect(params).toEqual(["viewer-hub", "viewer-hub", "IN", 300, 10]);
  });
});
