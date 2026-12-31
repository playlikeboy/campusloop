import { beforeEach, expect, test, vi } from "vitest";
import { PUBLIC_PROFILE_COLUMNS } from "@/server/social/profile-columns";
import { createFakeDb } from "@/test/fake-db";

const db = createFakeDb();
vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/hexclave", () => ({ hexclaveServerApp: { getUser: async () => null } }));

import { GET } from "./route";

beforeEach(() => vi.clearAllMocks());

test("the students of a branch are listed without their private columns", async () => {
  const response = await GET(new Request("https://campusloop.space/api/academics/branch/cse"), {
    params: Promise.resolve({ slug: "cse" }),
  });

  expect(response.status).toBe(200);
  expect(db.query.userProfiles.findMany).toHaveBeenCalledWith(expect.objectContaining({ columns: PUBLIC_PROFILE_COLUMNS }));
});
