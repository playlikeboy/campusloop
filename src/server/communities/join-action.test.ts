import { beforeEach, describe, expect, it, vi } from "vitest";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";
import { keepMembers } from "@/test/fake-members";

let db: FakeDb;
const notifyCommunityJoinRequest = vi.fn(async () => {});

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/trust-server", () => ({ assertCapability: vi.fn(async () => {}) }));
vi.mock("@/server/auth/user-sanctions", () => ({ assertNotSanctioned: vi.fn(async () => {}) }));
vi.mock("./community-notifications", () => ({ notifyCommunityJoinRequest, notifyCommunityJoinApproved: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { joinCommunity } = await import("./actions");

const club = (overrides: Record<string, unknown> = {}) => ({
  id: "club",
  slug: "chess",
  privacy: "PUBLIC",
  creatorId: "founder",
  ...overrides,
});
const mine = (status: string) => [{ communityId: "club", userId: "me", status }];

beforeEach(() => {
  db = createFakeDb();
  db.rows.userProfiles = [fakeProfile()];
  db.rows.communities = [club()];
  vi.mocked(hexclaveServerApp.getUser).mockResolvedValue({ id: "user-me" } as never);
  notifyCommunityJoinRequest.mockClear();
});

/** The Join button: one press joins, the next press leaves. */
describe("joinCommunity", () => {
  it("joins a public club and leaves it again", async () => {
    const members = keepMembers(db);
    expect(await joinCommunity("club")).toEqual({ joined: true, status: "ACTIVE" });
    expect(members()).toMatchObject(mine("ACTIVE"));
    expect(await joinCommunity("club")).toEqual({ joined: false, status: "NONE" });
    expect(members()).toEqual([]);
  });

  it("asks to join a private club and withdraws the request", async () => {
    db.rows.communities = [club({ privacy: "PRIVATE" })];
    const members = keepMembers(db);
    expect(await joinCommunity("club")).toEqual({ joined: false, status: "PENDING" });
    expect(notifyCommunityJoinRequest).toHaveBeenCalledTimes(1);
    expect(await joinCommunity("club")).toEqual({ joined: false, status: "NONE" });
    expect(members()).toEqual([]);
  });

  it("keeps the ban of a banned member", async () => {
    const members = keepMembers(db, mine("BANNED"));
    await expect(joinCommunity("club")).rejects.toThrow("You are banned from this community");
    expect(members()).toMatchObject(mine("BANNED"));
  });

  it("does not let the founding creator leave", async () => {
    db.rows.communities = [club({ creatorId: "me" })];
    const members = keepMembers(db, mine("ACTIVE"));
    await expect(joinCommunity("club")).rejects.toThrow("The founding creator cannot leave the community");
    expect(members()).toHaveLength(1);
  });
});
