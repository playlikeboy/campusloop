import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { conversations, messages, swipes } from "@/server/db/schema";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

const ADULT = "2001-06-05";

let db: FakeDb;
const createNotification = vi.fn(async (_input: { userId: string }) => true);
const requireCapability = vi.fn(async (): Promise<Response | null> => null);

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () => ({
    ok: true,
    user: { id: "user-me" },
    profile: fakeProfile({ dob: ADULT }),
  })),
}));
vi.mock("@/server/auth/trust-server", () => ({ requireCapability }));
vi.mock("@/server/notifications/notifications", () => ({ createNotification }));

const { DELETE, POST } = await import("./route");

const target = (overrides: Record<string, unknown> = {}) => ({
  id: "them",
  displayName: "Them",
  avatarUrl: "https://x/them.png",
  email: "them@example.edu",
  status: "ACTIVE",
  dob: ADULT,
  ...overrides,
});

const swipe = (body: Record<string, unknown>) =>
  POST(new Request("http://x/api/dating/swipe", { method: "POST", body: JSON.stringify(body) }));

async function expectRefused(body: Record<string, unknown>, status: number, error: string) {
  const res = await swipe(body);
  expect(res.status).toBe(status);
  expect(((await res.json()) as { error: string }).error).toContain(error);
  expect(db.writes).toHaveLength(0);
}

beforeEach(() => {
  db = createFakeDb();
  db.rows.userProfiles = [target()];
  createNotification.mockClear();
  requireCapability.mockReset().mockResolvedValue(null);
});

describe("which swipes are accepted", () => {
  it("needs the campus_match capability", async () => {
    requireCapability.mockResolvedValue(Response.json({ error: "Verify first" }, { status: 403 }));
    await expectRefused({ targetId: "them", direction: "LIKE" }, 403, "Verify first");
    expect(requireCapability).toHaveBeenCalledWith(expect.objectContaining({ id: "me" }), "campus_match");
  });

  it.each([
    ["no target", { direction: "LIKE" }],
    ["an empty target", { targetId: "  ", direction: "LIKE" }],
    ["a target that is not text", { targetId: ["them"], direction: "LIKE" }],
  ])("rejects a swipe with %s", async (_case, body) => {
    await expectRefused(body, 400, "Missing targetId parameter");
  });

  it("rejects a swipe on yourself", async () => {
    await expectRefused({ targetId: " me ", direction: "LIKE" }, 400, "You cannot swipe on yourself");
  });

  it("answers 404 for a profile that does not exist", async () => {
    db.rows.userProfiles = [];
    await expectRefused({ targetId: "them", direction: "LIKE" }, 404, "Target profile not found");
  });

  it.each(["BANNED", "SUSPENDED"])("rejects a swipe on a profile with status %s", async (status) => {
    db.rows.userProfiles = [target({ status })];
    await expectRefused({ targetId: "them", direction: "LIKE" }, 400, "Target profile is not active");
  });

  it.each([["SUPER_LIKE"], [""], [undefined], [1]])(
    "rejects %j as a direction instead of guessing",
    async (direction) => {
      await expectRefused({ targetId: "them", direction }, 400, "Direction must be either 'LIKE' or 'PASS'");
    }
  );
});

describe("matching", () => {
  const like = { targetId: "them", direction: "like" };
  const theyLikedMe = () => {
    db.rows.swipes = [{ swiperId: "them", targetId: "me", direction: "LIKE" }];
  };

  it("stores a like and says nothing about a match when it is one-sided", async () => {
    const res = await swipe(like);
    expect(await res.json()).toEqual({ matched: false });
    expect(db.writes).toEqual([
      { op: "insert", table: swipes, data: { swiperId: "me", targetId: "them", direction: "LIKE" } },
    ]);
    expect(createNotification).not.toHaveBeenCalled();
  });

  it("never matches on a pass, and does not tell who liked you", async () => {
    theyLikedMe();
    const res = await swipe({ targetId: "them", direction: "PASS" });
    expect(await res.json()).toEqual({ matched: false });
    expect(db.query.swipes.findFirst).not.toHaveBeenCalled();
  });

  it("opens one chat for a new match, greets once and tells both people", async () => {
    theyLikedMe();
    db.insertResults.push([], [{ id: "chat-new" }]);
    const res = await swipe(like);
    expect(await res.json()).toEqual({
      matched: true,
      conversationId: "chat-new",
      matchedUser: { displayName: "Them", avatarUrl: "https://x/them.png" },
    });
    expect(db.writes.filter((w) => w.table === conversations)).toHaveLength(1);
    expect(db.writes.filter((w) => w.table === messages)).toHaveLength(1);
    expect(createNotification.mock.calls.map(([sent]) => sent.userId).sort()).toEqual(["me", "them"]);
  });

  it("uses the chat the two already have, without a second greeting or notification", async () => {
    theyLikedMe();
    db.rows.conversations = [{ id: "chat-old" }];
    const res = await swipe(like);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ matched: true, conversationId: "chat-old" });
    expect(db.writes.map((w) => w.table)).toEqual([swipes]);
    expect(createNotification).not.toHaveBeenCalled();
  });
});

describe("taking swipes back", () => {
  async function deleteFilter(query: string) {
    const where = vi.fn(async (_filter: Parameters<PgDialect["sqlToQuery"]>[0]) => []);
    vi.spyOn(db, "delete").mockReturnValue({ where } as never);
    const res = await DELETE(new Request(`http://x/api/dating/swipe${query}`, { method: "DELETE" }));
    expect(res.status).toBe(200);
    expect(where).toHaveBeenCalledTimes(1);
    return new PgDialect().sqlToQuery(where.mock.calls[0][0]);
  }

  it("brings back skipped profiles only, so likes and matches stay", async () => {
    const { sql, params } = await deleteFilter("");
    expect(sql).toContain('"direction" =');
    expect(params).toEqual(["me", "PASS"]);
  });

  it("undoes one swipe, whatever its direction", async () => {
    const { params } = await deleteFilter("?targetId=them");
    expect(params).toEqual(["me", "them"]);
  });
});
