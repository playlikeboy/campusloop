import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb } from "@/test/fake-db";
import { keepMembers } from "@/test/fake-members";

let db: FakeDb;
const adjustCommunityPoints = vi.fn(async () => {});
vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/social/social-points", () => ({ adjustCommunityPoints, COMMUNITY_JOIN_POINTS: 15 }));

const { canListMembers, communityRole, endMembership, membershipColumns, startMembership, visibleMembers } =
  await import("./membership");

const club = (privacy = "PUBLIC") => ({ id: "club", privacy, creatorId: "founder" });
const mine = (status: string) => [{ communityId: "club", userId: "me", status }];

beforeEach(() => {
  db = createFakeDb();
  adjustCommunityPoints.mockClear();
});

describe("joining a club", () => {
  it.each(["PUBLIC", "UNLISTED"])("makes the person an active member of a %s club", async (privacy) => {
    const members = keepMembers(db);
    expect(await startMembership(club(privacy), "me")).toEqual({ status: "ACTIVE", isNew: true });
    expect(members()).toMatchObject([{ communityId: "club", userId: "me", role: "MEMBER", status: "ACTIVE" }]);
    expect(adjustCommunityPoints).toHaveBeenCalledWith("club", 15);
  });

  it("only sends a request to a private club", async () => {
    const members = keepMembers(db);
    expect(await startMembership(club("PRIVATE"), "me")).toEqual({ status: "PENDING", isNew: true });
    expect(members()).toMatchObject([{ userId: "me", status: "PENDING" }]);
    expect(adjustCommunityPoints).not.toHaveBeenCalled();
  });

  it.each(["ACTIVE", "PENDING", "BANNED"])("leaves a row that is %s as it is", async (status) => {
    const members = keepMembers(db, mine(status));
    expect(await startMembership(club(), "me")).toEqual({ status, isNew: false });
    expect(members()).toMatchObject(mine(status));
    expect(adjustCommunityPoints).not.toHaveBeenCalled();
  });
});

describe("leaving a club", () => {
  it("removes the member and takes the join points back", async () => {
    const members = keepMembers(db, mine("ACTIVE"));
    expect(await endMembership(club(), "me")).toEqual({ ok: true });
    expect(members()).toEqual([]);
    expect(adjustCommunityPoints).toHaveBeenCalledWith("club", -15);
  });

  it("withdraws a request, which never earned points", async () => {
    const members = keepMembers(db, mine("PENDING"));
    await endMembership(club("PRIVATE"), "me");
    expect(members()).toEqual([]);
    expect(adjustCommunityPoints).not.toHaveBeenCalled();
  });

  it("keeps the ban of a banned member", async () => {
    const members = keepMembers(db, mine("BANNED"));
    await endMembership(club(), "me");
    expect(members()).toMatchObject(mine("BANNED"));
    expect(adjustCommunityPoints).not.toHaveBeenCalled();
  });

  it("does not remove anyone else", async () => {
    const other = { communityId: "club", userId: "other", status: "ACTIVE" };
    const members = keepMembers(db, [...mine("ACTIVE"), other]);
    await endMembership(club(), "me");
    expect(members()).toMatchObject([other]);
  });

  it("is refused to the founding creator", async () => {
    const members = keepMembers(db, [{ communityId: "club", userId: "founder", role: "ADMIN", status: "ACTIVE" }]);
    expect(await endMembership(club(), "founder")).toMatchObject({ ok: false });
    expect(members()).toHaveLength(1);
  });
});

describe("the role of a person in a club", () => {
  it.each([
    ["a visitor", undefined, null, { isMember: false, isAdmin: false }],
    ["an active member", { role: "MEMBER", status: "ACTIVE" }, "me", { isMember: true, isAdmin: false }],
    ["an active admin", { role: "ADMIN", status: "ACTIVE" }, "me", { isMember: true, isAdmin: true }],
    ["a banned admin", { role: "ADMIN", status: "BANNED" }, "me", { isMember: false, isAdmin: false }],
    ["a person who waits", { role: "MEMBER", status: "PENDING" }, "me", { isMember: false, isAdmin: false }],
    ["the founding creator without a row", undefined, "founder", { isMember: false, isAdmin: true }],
  ])("is right for %s", (_case, membership, profileId, role) => {
    expect(communityRole(club(), membership, profileId)).toEqual(role);
  });
});

describe("who may see the members of a club", () => {
  const visitor = { isMember: false, isAdmin: false };
  const member = { isMember: true, isAdmin: false };
  const admin = { isMember: true, isAdmin: true };

  it("shows the active members of a public or unlisted club to everyone", () => {
    expect(canListMembers(club("PUBLIC"), visitor, "ACTIVE")).toBe(true);
    expect(canListMembers(club("UNLISTED"), visitor, "ACTIVE")).toBe(true);
  });

  it("shows the active members of a private club to its members only", () => {
    expect(canListMembers(club("PRIVATE"), visitor, "ACTIVE")).toBe(false);
    expect(canListMembers(club("PRIVATE"), member, "ACTIVE")).toBe(true);
  });

  it.each(["PENDING", "BANNED", "anything else"])("shows people who are %s to the club's admins only", (status) => {
    for (const privacy of ["PUBLIC", "UNLISTED", "PRIVATE"]) {
      expect(canListMembers(club(privacy), visitor, status)).toBe(false);
      expect(canListMembers(club(privacy), member, status)).toBe(false);
      expect(canListMembers(club(privacy), admin, status)).toBe(true);
    }
  });

  it("filters the rows of a club for the person who looks", () => {
    const members = [
      { userId: "founder", role: "ADMIN", status: "ACTIVE" },
      { userId: "student", role: "MEMBER", status: "ACTIVE" },
      { userId: "newcomer", role: "MEMBER", status: "PENDING" },
      { userId: "troll", role: "MEMBER", status: "BANNED" },
    ];
    const seenBy = (privacy: string, viewer: string | null) =>
      visibleMembers({ ...club(privacy), members }, viewer).map((row) => row.userId);

    expect(seenBy("PUBLIC", null)).toEqual(["founder", "student"]);
    expect(seenBy("PUBLIC", "troll")).toEqual(["founder", "student"]);
    expect(seenBy("PRIVATE", null)).toEqual([]);
    expect(seenBy("PRIVATE", "newcomer")).toEqual([]);
    expect(seenBy("PRIVATE", "student")).toEqual(["founder", "student"]);
    expect(seenBy("PRIVATE", "founder")).toHaveLength(4);
  });
});

describe("the member columns of a list of clubs", () => {
  const render = (profileId: string | null) => {
    const { activeMembersCount, viewerIsMember } = membershipColumns(profileId);
    const [count, viewer] = [activeMembersCount.sql, viewerIsMember.sql].map((part) => new PgDialect().sqlToQuery(part));
    return { count, viewer };
  };

  it("count active members only", () => {
    expect(render("me").count.sql).toMatch(/count\(\*\).+cm\.status = 'ACTIVE'/);
  });

  it("look the person up with a bound id, and say no to a visitor", () => {
    expect(render("me").viewer).toMatchObject({ params: ["me"], sql: expect.stringContaining("cm.status = 'ACTIVE'") });
    expect(render(null).viewer).toMatchObject({ params: [], sql: "false" });
  });
});
