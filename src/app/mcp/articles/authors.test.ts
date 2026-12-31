import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { PUBLIC_PROFILE_COLUMNS } from "@/server/social/profile-columns";
import { createFakeDb } from "@/test/fake-db";

const db = createFakeDb();
vi.mock("server-only", () => ({}));
vi.mock("@/server/db", () => ({ getDb: () => db }));

import { POST } from "./route";

const KEY = "test-mcp-articles-key";

async function call(name: string, args: Record<string, unknown>, key?: string): Promise<Response> {
  return POST(
    new NextRequest("https://campusloop.space/mcp/articles", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(key && { "x-api-key": key }) },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    })
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("MCP_ARTICLES_API_KEY", KEY);
  db.writes.length = 0;
  db.rows.userProfiles = [{ id: "asha", username: "asha" }];
});

describe("author tools", () => {
  test("anyone can look an author up, but only what is public", async () => {
    await call("get_author", { username: "asha" });

    const [query] = db.query.userProfiles.findFirst.mock.calls[0];
    expect(query.columns).toBe(PUBLIC_PROFILE_COLUMNS);
    expect(new PgDialect().sqlToQuery(query.with.articles.where as SQL).params).toEqual(["PUBLISHED"]);
  });

  test("no key can change a role, points or the seeded mark", async () => {
    await call("update_author_account", { username: "asha", headline: "Editor", role: "ADMIN", points: 900, isSeeded: true }, KEY);

    expect(db.writes).toHaveLength(1);
    expect(db.writes[0].data).toEqual({ headline: "Editor", updatedAt: expect.any(Date) });
  });
});
