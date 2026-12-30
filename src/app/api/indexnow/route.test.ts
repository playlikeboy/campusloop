import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb } from "@/test/fake-db";

const KEY = "test-indexnow-key";
let db: FakeDb;
vi.mock("@/server/db", () => ({ getDb: () => db }));

vi.stubEnv("INDEXNOW_KEY", KEY);
const { GET } = await import("./route");

const filterOf = (table: "events" | "communities") => {
  const [{ where }] = db.query[table].findMany.mock.calls[0] as unknown as [{ where?: SQL }];
  return where ? new PgDialect().sqlToQuery(where).params : [];
};

beforeEach(() => {
  db = createFakeDb();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 200 })));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A search engine publishes every link it is given. */
describe("the links sent to search engines", () => {
  it("include published public events and public communities only", async () => {
    const res = await GET(new NextRequest(`http://x/api/indexnow?key=${KEY}`));
    expect(res.status).toBe(200);
    expect(filterOf("events")).toEqual(["PUBLISHED", "PUBLIC"]);
    expect(filterOf("communities")).toEqual(["PUBLIC"]);
  });
});
