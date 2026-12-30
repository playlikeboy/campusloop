import { beforeEach, describe, expect, it, vi } from "vitest";

const getDb = vi.hoisted(() => vi.fn());
vi.mock("@/server/db", () => ({ getDb }));

import { createMockDb } from "@/test/mock-db";
import {
  clampLeaderboardLimit,
  getInviteLeaderboard,
  inviteBoardsFor,
  parseLeaderboardScope,
  rankLeaders,
} from "./leaderboard";

beforeEach(() => {
  getDb.mockReset();
  getDb.mockReturnValue(
    createMockDb({
      selectRows: [
        { username: "riya", displayName: "Riya", avatarUrl: null, invites: 9, college: "BIT Mesra" },
        { username: "arjun", displayName: "Arjun", avatarUrl: null, invites: 9, college: "BIT Mesra" },
        { username: "dev", displayName: "Dev", avatarUrl: null, invites: 2, college: "BIT Mesra" },
      ],
    })
  );
});

describe("clampLeaderboardLimit", () => {
  it("defaults bad input and caps large requests", () => {
    expect(clampLeaderboardLimit(null)).toBe(25);
    expect(clampLeaderboardLimit("abc")).toBe(25);
    expect(clampLeaderboardLimit(-4)).toBe(25);
    expect(clampLeaderboardLimit("10")).toBe(10);
    expect(clampLeaderboardLimit(5000)).toBe(50);
  });
});

describe("parseLeaderboardScope", () => {
  it("knows the three scopes and reads anything else as the member's college", () => {
    expect(parseLeaderboardScope("all")).toBe("all");
    expect(parseLeaderboardScope("country")).toBe("country");
    expect(parseLeaderboardScope("campus")).toBe("campus");
    expect(parseLeaderboardScope("planet")).toBe("campus");
    expect(parseLeaderboardScope(null)).toBe("campus");
  });
});

describe("inviteBoardsFor", () => {
  it("names the country of the member's college", () => {
    expect(inviteBoardsFor({ id: "i1", slug: "unilag", country: "Nigeria", countryCode: "ng" })).toEqual({
      institutionId: "i1",
      country: { code: "NG", name: "Nigeria" },
    });
  });

  it("offers no country board when the college has no valid country", () => {
    expect(inviteBoardsFor({ id: "i1", slug: "somewhere", countryCode: "" })).toEqual({
      institutionId: "i1",
      country: null,
    });
  });

  it("gives a member without a college no board of their own", () => {
    expect(inviteBoardsFor(null)).toEqual({ institutionId: null, country: null });
    // Campus Preview is stored as an Indian college, but nobody studies there.
    expect(inviteBoardsFor({ id: "hub", slug: "viewer-hub", country: "India", countryCode: "IN" })).toEqual({
      institutionId: null,
      country: null,
    });
  });
});

describe("rankLeaders", () => {
  it("gives equal invite counts the same rank", () => {
    const ranked = rankLeaders([{ invites: 9 }, { invites: 9 }, { invites: 2 }, { invites: 1 }]);
    expect(ranked.map((r) => r.rank)).toEqual([1, 1, 3, 4]);
  });
});

describe("getInviteLeaderboard", () => {
  it("returns ranked rows with only public fields", async () => {
    const leaders = await getInviteLeaderboard({ scope: "campus", institutionId: "inst-1" });
    expect(leaders.map((l) => [l.rank, l.username])).toEqual([
      [1, "riya"],
      [1, "arjun"],
      [3, "dev"],
    ]);
    expect(Object.keys(leaders[0]).sort()).toEqual(
      ["avatarUrl", "college", "displayName", "invites", "rank", "username"].sort()
    );
  });

  it("returns nobody, not everyone, when the member has no college or country", async () => {
    await expect(getInviteLeaderboard({ scope: "campus", institutionId: null })).resolves.toEqual([]);
    await expect(getInviteLeaderboard({ scope: "country", countryCode: null })).resolves.toEqual([]);
    expect(getDb).not.toHaveBeenCalled();
  });

  it("reads the country and all colleges boards", async () => {
    await expect(getInviteLeaderboard({ scope: "country", countryCode: "NG" })).resolves.toHaveLength(3);
    await expect(getInviteLeaderboard({ scope: "all" })).resolves.toHaveLength(3);
  });
});
