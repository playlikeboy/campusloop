import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { follows } from "@/server/db/schema";
import { createFakeDb, type FakeDb } from "@/test/fake-db";

let db: FakeDb;
vi.mock("@/server/db", () => ({ getDb: () => db }));

const { followUser, unfollowUser } = await import("./follows");

beforeEach(() => {
  db = createFakeDb();
});

describe("followUser", () => {
  it("refuses to let a student follow themselves", async () => {
    await expect(followUser("asha", "asha")).rejects.toThrow("Cannot follow yourself");
    expect(db.writes).toHaveLength(0);
  });

  it("creates one edge for a first follow", async () => {
    db.insertResults.push([{ id: "f1" }]);
    expect(await followUser("asha", "ravi")).toEqual({ isFollowing: true, created: true, isFriend: false });
    expect(db.writes).toEqual([
      { op: "insert", table: follows, data: { followerId: "asha", followingId: "ravi" } },
    ]);
  });

  it("does nothing for a repeated follow, so no second notification goes out", async () => {
    db.insertResults.push([]);
    expect(await followUser("asha", "ravi")).toEqual({ isFollowing: true, created: false, isFriend: false });
  });

  it("makes friends when the other student already follows back", async () => {
    db.insertResults.push([{ id: "f1" }]);
    db.execute.mockResolvedValueOnce({ rows: [{ id: "f1" }, { id: "f2" }] } as never);
    expect(await followUser("asha", "ravi")).toEqual({ isFollowing: true, created: true, isFriend: true });
  });

  it("keeps two friends friends when one of them follows again", async () => {
    db.insertResults.push([]);
    db.rows.follows = [{ id: "f1" }];
    expect(await followUser("asha", "ravi")).toEqual({ isFollowing: true, created: false, isFriend: true });
  });

  it("marks a friendship only while both edges exist", async () => {
    await followUser("asha", "ravi");
    const [statement] = db.execute.mock.calls[0] as unknown as [never];
    const { sql, params } = new PgDialect().sqlToQuery(statement);
    const text = sql.replace(/\$(\d+)/g, (_, index) => String(params[index - 1])).replace(/\s+/g, " ");
    expect(text).toContain("SET is_mutual = TRUE");
    for (const edge of [
      "r.follower_id = asha AND r.following_id = ravi",
      "r.follower_id = ravi AND r.following_id = asha",
    ]) {
      expect(text).toContain(`AND EXISTS ( SELECT 1 FROM follows r WHERE ${edge} )`);
    }
  });
});

describe("unfollowUser", () => {
  const notFollowing = { isFollowing: false, created: false, isFriend: false };

  it("does nothing when a student unfollows themselves", async () => {
    expect(await unfollowUser("asha", "asha")).toEqual(notFollowing);
    expect(db.writes).toHaveLength(0);
  });

  it("ends the friendship when the edge is removed", async () => {
    db.deleteResults.push([{ id: "f1" }]);
    expect(await unfollowUser("asha", "ravi")).toEqual(notFollowing);
    expect(db.writes).toEqual([
      { op: "delete", table: follows },
      { op: "update", table: follows, data: { isMutual: false } },
    ]);
  });

  it("leaves the other edge alone when there was nothing to remove", async () => {
    expect(await unfollowUser("asha", "ravi")).toEqual(notFollowing);
    expect(db.writes.map((w) => w.op)).toEqual(["delete"]);
  });
});
