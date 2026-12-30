import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";
import { keepMembers } from "@/test/fake-members";

let db: FakeDb;
const adjustCommunityPoints = vi.fn(async () => {});
const notifyCommunityJoinRequest = vi.fn(async () => {});

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/platform/server-cache", () => ({ getCachedAuthUser: vi.fn(async () => ({ id: "user-me" })) }));
vi.mock("@/server/auth/trust-server", () => ({ requireCapability: vi.fn(async () => null) }));
vi.mock("@/server/platform/background", () => ({ runInBackground: vi.fn() }));
vi.mock("@/server/streaks/streak-service", () => ({ recordStreakActivity: vi.fn(async () => {}) }));
vi.mock("@/server/communities/community-notifications", () => ({ notifyCommunityJoinRequest }));
vi.mock("@/server/social/social-points", () => ({ adjustCommunityPoints, COMMUNITY_JOIN_POINTS: 15 }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { POST } = await import("./route");

const join = async () => {
  const res = await POST(new Request("http://x", { method: "POST" }), { params: Promise.resolve({ id: "club" }) });
  return { status: res.status, body: await res.json() };
};
const mine = (status: string) => [{ communityId: "club", userId: "me", status }];

beforeEach(() => {
  db = createFakeDb();
  db.rows.userProfiles = [fakeProfile()];
  db.rows.communities = [{ id: "club", slug: "chess", privacy: "PUBLIC", creatorId: "founder" }];
  adjustCommunityPoints.mockClear();
  notifyCommunityJoinRequest.mockClear();
});

describe("POST /api/communities/[id]/join", () => {
  it("makes the person an active member of a public club", async () => {
    const members = keepMembers(db);
    expect(await join()).toEqual({ status: 200, body: { success: true, joined: true, status: "ACTIVE" } });
    expect(members()).toMatchObject(mine("ACTIVE"));
    expect(adjustCommunityPoints).toHaveBeenCalledWith("club", 15);
    expect(notifyCommunityJoinRequest).not.toHaveBeenCalled();
  });

  it("asks the admins of a private club", async () => {
    db.rows.communities = [{ id: "club", slug: "chess", privacy: "PRIVATE", creatorId: "founder" }];
    const members = keepMembers(db);
    expect(await join()).toEqual({ status: 200, body: { success: true, joined: false, status: "PENDING" } });
    expect(members()).toMatchObject(mine("PENDING"));
    expect(adjustCommunityPoints).not.toHaveBeenCalled();
    expect(notifyCommunityJoinRequest).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["BANNED", false],
    ["PENDING", false],
    ["ACTIVE", true],
  ])("changes nothing for a person who is %s", async (status, joined) => {
    const members = keepMembers(db, mine(status));
    expect(await join()).toEqual({ status: 200, body: { success: true, alreadyMember: true, joined, status } });
    expect(members()).toMatchObject(mine(status));
    expect(adjustCommunityPoints).not.toHaveBeenCalled();
    expect(notifyCommunityJoinRequest).not.toHaveBeenCalled();
  });
});
