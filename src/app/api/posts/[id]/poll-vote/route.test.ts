import { beforeEach, describe, expect, it, vi } from "vitest";
import { pollVotes } from "@/server/db/schema";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
const requireCapability = vi.fn(async (): Promise<Response | null> => null);

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () => ({ ok: true, user: { id: "user-me" }, profile: fakeProfile() })),
}));
vi.mock("@/server/auth/trust-server", () => ({ requireCapability }));
vi.mock("@/server/platform/background", () => ({ runInBackground: vi.fn() }));
vi.mock("@/server/streaks/streak-service", () => ({ recordStreakActivity: vi.fn(async () => {}) }));

const { POST } = await import("./route");

const vote = (body: unknown = { optionId: "opt-1" }) =>
  POST(new Request("http://x/api/posts/p1/poll-vote", { method: "POST", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: "p1" }),
  });

async function expectRefused(res: Response, status: number, error: string) {
  expect(res.status).toBe(status);
  expect(await res.json()).toEqual({ error });
  expect(db.writes).toHaveLength(0);
}

beforeEach(() => {
  db = createFakeDb();
  db.rows.posts = [{ id: "p1", status: "PUBLISHED", type: "POLL" }];
  db.rows.pollOptions = [{ id: "opt-1", postId: "p1", text: "Mess" }];
  requireCapability.mockReset().mockResolvedValue(null);
});

describe("POST /api/posts/[id]/poll-vote", () => {
  it("stores one vote for the signed-in student", async () => {
    const res = await vote({ optionId: " opt-1 ", userId: "someone-else" });
    expect(res.status).toBe(201);
    expect(db.writes).toEqual([
      { op: "insert", table: pollVotes, data: { postId: "p1", optionId: "opt-1", userId: "me" } },
    ]);
  });

  it("stops a member who lacks the vote capability", async () => {
    requireCapability.mockResolvedValue(Response.json({ code: "BANNED" }, { status: 403 }));
    expect((await vote()).status).toBe(403);
    expect(db.writes).toHaveLength(0);
  });

  it.each([
    ["no option", {}],
    ["an empty option", { optionId: "  " }],
    ["an option that is not text", { optionId: ["opt-1"] }],
  ])("rejects a vote with %s", async (_case, body) => {
    await expectRefused(await vote(body), 400, "Missing or invalid optionId");
  });

  it("answers 404 for a post that does not exist", async () => {
    db.rows.posts = [];
    await expectRefused(await vote(), 404, "Post not found");
  });

  describe("on a poll in a private community", () => {
    beforeEach(() => {
      db.rows.posts = [{ id: "p1", status: "PUBLISHED", type: "POLL", communityId: "club" }];
      db.rows.communities = [{ privacy: "PRIVATE", creatorId: "founder" }];
    });

    it.each([
      ["someone who never joined", undefined],
      ["a person whose request still waits", { status: "PENDING" }],
      ["a banned member", { status: "BANNED" }],
    ])("answers 404 to %s, as the post itself does", async (_case, membership) => {
      db.rows.communityMembers = membership ? [membership] : [];
      await expectRefused(await vote(), 404, "Post not found");
    });

    it("takes the vote of an active member", async () => {
      db.rows.communityMembers = [{ status: "ACTIVE" }];
      expect((await vote()).status).toBe(201);
    });

    it("takes the vote of the founding creator", async () => {
      db.rows.communities = [{ privacy: "PRIVATE", creatorId: "me" }];
      expect((await vote()).status).toBe(201);
    });
  });

  it.each(["DELETED", "HIDDEN", "PENDING_REVIEW"])(
    "takes no vote on a poll with status %s",
    async (status) => {
      db.rows.posts = [{ id: "p1", status, type: "POLL" }];
      await expectRefused(await vote(), 400, "This poll is not currently active");
    }
  );

  it("takes no vote on a post that is not a poll", async () => {
    db.rows.posts = [{ id: "p1", status: "PUBLISHED", type: "NORMAL" }];
    await expectRefused(await vote(), 400, "Post is not a poll");
  });

  it("answers 404 for an option that does not exist", async () => {
    db.rows.pollOptions = [];
    await expectRefused(await vote(), 404, "Poll option not found");
  });

  it("rejects an option that belongs to another poll", async () => {
    db.rows.pollOptions = [{ id: "opt-1", postId: "other-poll", text: "Alien" }];
    await expectRefused(await vote(), 400, "Poll option does not belong to this poll");
  });

  it("rejects a second vote on the same poll", async () => {
    db.rows.pollVotes = [{ id: "v1", postId: "p1", userId: "me", optionId: "opt-2" }];
    await expectRefused(await vote(), 400, "You have already voted on this poll");
  });

  it("rejects the slower of two votes sent at the same time", async () => {
    // Neither request sees a vote yet; the unique index turns the second insert into no row.
    db.insertResults.push([]);
    const res = await vote();
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "You have already voted on this poll" });
  });
});
