import { beforeEach, describe, expect, it, vi } from "vitest";
import { communities, communityMembers } from "@/server/db/schema";
import { createFakeDb, type FakeDb } from "@/test/fake-db";

let db: FakeDb;
const adjustCommunityPoints = vi.fn(async () => {});

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/platform/server-cache", () => ({ getCachedAuthUser: vi.fn(async () => ({ id: "user-me" })) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/social/social-points", () => ({ adjustCommunityPoints, COMMUNITY_JOIN_POINTS: 15 }));

const { POST } = await import("./route");
const leave = () => POST(new Request("http://x", { method: "POST" }), { params: Promise.resolve({ id: "c1" }) });

beforeEach(() => {
  db = createFakeDb();
  db.rows.userProfiles = [{ id: "me" }];
  db.rows.communities = [{ id: "c1", slug: "c1", creatorId: "someone" }];
  adjustCommunityPoints.mockClear();
});

describe("POST /api/communities/[id]/leave", () => {
  it("takes back the 15 join points when an ACTIVE member leaves", async () => {
    db.deleteResults.push([{ status: "ACTIVE" }]);
    const res = await leave();
    expect(res.status).toBe(200);
    expect(db.writes[0]).toMatchObject({ op: "delete", table: communityMembers });
    expect(adjustCommunityPoints).toHaveBeenCalledWith("c1", -15);
  });

  it("takes nothing back for a cancelled PENDING request (it never earned points)", async () => {
    db.deleteResults.push([{ status: "PENDING" }]);
    await leave();
    expect(adjustCommunityPoints).not.toHaveBeenCalled();
  });

  it("takes nothing back when there was no membership", async () => {
    db.deleteResults.push([]);
    await leave();
    expect(adjustCommunityPoints).not.toHaveBeenCalled();
    expect(db.writes.some((w) => w.table === communities)).toBe(false);
  });
});
