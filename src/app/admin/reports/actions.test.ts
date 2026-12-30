import { drizzle } from "drizzle-orm/pg-proxy";
import { beforeEach, describe, expect, it, vi } from "vitest";

let statements: { sql: string; params: unknown[] }[] = [];
const db = drizzle(async (sql, params) => {
  statements.push({ sql, params });
  return { rows: [] };
});

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/app/admin/_lib/guard", () => ({
  getAdminDb: vi.fn(async () => db),
  requireAdminProfile: vi.fn(async () => ({ profile: { id: "admin-1" } })),
}));

const actions = await import("./actions");

const updateOf = (table: string) => statements.find((s) => s.sql.startsWith(`update "${table}"`));

beforeEach(() => {
  statements = [];
});

describe("deciding on reported content", () => {
  it.each([
    ["keepReportedComment", "comments", "PUBLISHED"],
    ["hideReportedComment", "comments", "HIDDEN"],
    ["keepPost", "posts", "PUBLISHED"],
    ["hidePost", "posts", "HIDDEN"],
  ] as const)("%s never brings back something its author deleted", async (action, table, status) => {
    await actions[action]("target-1");
    const update = updateOf(table);
    expect(update?.sql).toContain(`"${table}"."status" <> `);
    expect(update?.params).toEqual(expect.arrayContaining([status, "target-1", "DELETED"]));
  });

  it("closes the reports even when the comment is already gone", async () => {
    await actions.keepReportedComment("comment-1");
    expect(updateOf("reports")?.params).toEqual(
      expect.arrayContaining(["RESOLVED", "comment-1", "COMMENT"])
    );
  });
});
