import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { NextRequest } from "next/server";
import { beforeEach, expect, test, vi } from "vitest";
import { createFakeDb } from "@/test/fake-db";

let viewer: { id: string } | null = null;
const db = createFakeDb();
vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/platform/server-cache", () => ({ getCachedAuthUser: async () => viewer }));

import { GET } from "./route";

beforeEach(() => {
  vi.clearAllMocks();
  viewer = null;
  db.rows.userProfiles = [{ id: "asha", userId: "account-asha" }];
});

/** The status the articles were asked for. */
async function statusFor(asked: string): Promise<unknown> {
  await GET(new NextRequest(`https://campusloop.space/api/articles/user/asha?status=${asked}`), {
    params: Promise.resolve({ username: "asha" }),
  });
  const { where } = db.query.articles.findMany.mock.calls[0][0] as { where: SQL };
  return new PgDialect().sqlToQuery(where).params[1];
}

test("a guest gets published articles, whatever they ask for", async () => {
  expect(await statusFor("DRAFT")).toBe("PUBLISHED");
});

test("another member gets published articles, whatever they ask for", async () => {
  viewer = { id: "account-ravi" };

  expect(await statusFor("DRAFT")).toBe("PUBLISHED");
});

test("the author gets their drafts", async () => {
  viewer = { id: "account-asha" };

  expect(await statusFor("DRAFT")).toBe("DRAFT");
});
