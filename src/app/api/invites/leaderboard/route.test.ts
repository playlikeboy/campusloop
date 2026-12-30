import { beforeEach, describe, expect, it, vi } from "vitest";

const getDb = vi.hoisted(() => vi.fn());
vi.mock("@/server/db", () => ({ getDb }));
vi.mock("@/server/platform/server-cache", () => ({ getCachedAuthUser: vi.fn(async () => ({ id: "auth-1" })) }));

import { createMockDb } from "@/test/mock-db";
import { GET } from "./route";

const EVERYONE = [{ username: "riya", displayName: "Riya", avatarUrl: null, invites: 9, college: "BIT Mesra" }];

function signIn(institution: Record<string, unknown> | null) {
  getDb.mockReturnValue(
    createMockDb({
      tables: { userProfiles: [{ id: "p1", username: "ada", referralCount: 2, institution }] },
      selectRows: EVERYONE,
    })
  );
}

async function board(scope: string) {
  const res = await GET(new Request(`https://campusloop.space/api/invites/leaderboard?scope=${scope}`));
  expect(res.status).toBe(200);
  return (await res.json()) as {
    scope: string;
    leaders: unknown[];
    hasCollege: boolean;
    country: { code: string; name: string } | null;
  };
}

beforeEach(() => {
  getDb.mockReset();
});

describe("GET /api/invites/leaderboard", () => {
  it("does not show everyone as the college board when the member has no college", async () => {
    signIn(null);
    expect(await board("campus")).toMatchObject({ scope: "campus", leaders: [], hasCollege: false, country: null });
    expect(await board("country")).toMatchObject({ scope: "country", leaders: [], country: null });
    expect((await board("all")).leaders).toHaveLength(1);
  });

  it("offers the board of the country the member's college is in", async () => {
    signIn({ id: "i1", slug: "university-of-lagos", country: "Nigeria", countryCode: "NG" });
    const result = await board("country");
    expect(result).toMatchObject({ scope: "country", hasCollege: true, country: { code: "NG", name: "Nigeria" } });
    expect(result.leaders).toHaveLength(1);
  });
});
