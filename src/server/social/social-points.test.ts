import { beforeEach, describe, expect, it, vi } from "vitest";
import { communities } from "@/server/db/schema";
import { createFakeDb, type FakeDb } from "@/test/fake-db";

let db: FakeDb;
const awardPoints = vi.fn(async () => ({ credited: -5 }));
vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("./gamification-server", () => ({ awardPoints }));

const { adjustCommunityPoints, postPointsHolder, reversePostPoints } = await import("./social-points");

beforeEach(() => {
  db = createFakeDb();
  awardPoints.mockClear();
});

describe("postPointsHolder", () => {
  it("charges the stored author", () => {
    expect(postPointsHolder({ authorId: "a", isAnonymous: false }, { id: "mod", isStaff: true, isOwner: false })).toBe("a");
  });
  it("charges the owner deleting their own anonymous post", () => {
    expect(postPointsHolder({ authorId: null, isAnonymous: true }, { id: "me", isStaff: false, isOwner: true })).toBe("me");
  });
  it("charges nobody when staff delete an anonymous post", () => {
    expect(postPointsHolder({ authorId: null, isAnonymous: true }, { id: "mod", isStaff: true, isOwner: true })).toBeNull();
  });
});

describe("reversePostPoints", () => {
  it("takes 5 from the author through awardPoints and 5 from the community", async () => {
    await reversePostPoints({ communityId: "c1" }, "a");
    expect(awardPoints).toHaveBeenCalledWith("a", -5, "DELETE_POST", { bypassCaps: true });
    expect(db.writes).toEqual([{ op: "update", table: communities, data: { points: expect.anything() } }]);
  });
  it("skips the community when the post had none", async () => {
    await reversePostPoints({ communityId: null }, "a");
    expect(db.writes).toHaveLength(0);
  });
});

describe("adjustCommunityPoints", () => {
  it("ignores a zero change", async () => {
    await adjustCommunityPoints("c1", 0);
    expect(db.writes).toHaveLength(0);
  });
});
