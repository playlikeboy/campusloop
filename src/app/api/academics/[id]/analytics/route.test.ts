import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { academicResources, academicResourceVotes } from "@/server/db/schema";
import { clearAnalyticsRateLimits } from "@/server/platform/analytics-cache";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
let authUser: { id: string } | null = null;

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/platform/server-cache", () => ({
  getCachedAuthUser: vi.fn(async () => authUser),
  getCachedUserProfile: vi.fn(async () => (authUser ? fakeProfile() : null)),
}));
vi.mock("@/server/platform/redis", () => ({ getRedis: () => null }));
vi.mock("@/server/platform/user-behavior", () => ({ trackUserBehavior: vi.fn(async () => {}) }));
vi.mock("@/server/platform/background", () => ({ runInBackground: vi.fn() }));
vi.mock("@/server/streaks/streak-service", () => ({ recordStreakActivity: vi.fn(async () => {}) }));

const { POST } = await import("./route");

const note = {
  id: "note1",
  subjectCode: "CS201",
  subjectName: "Data Structures",
  branch: "CSE",
  viewsCount: 50,
  downloadsCount: 20,
  upvotesCount: 15,
  downvotesCount: 3,
};

const MINUTE_MS = 60_000;

const act = (action: string, headers: Record<string, string> = {}, id = "note1") =>
  POST(
    new Request(`http://x/api/academics/${id}/analytics`, {
      method: "POST",
      headers,
      body: JSON.stringify({ action }),
    }),
    { params: Promise.resolve({ id }) }
  );
const from = (ip: string) => ({ "x-forwarded-for": ip });

const counterWrites = () => db.writes.filter((w) => w.op === "update" && w.table === academicResources);
const voteWrites = () => db.writes.filter((w) => w.table === academicResourceVotes);

/** The row the next update returns, with the counters the database would have stored. */
const nextUpdateReturns = (changes: Partial<typeof note>) =>
  db.updateResults.unshift([{ ...note, ...changes }]);

/** The SQL a write puts into one counter column, e.g. `"..."."views_count" + 1`. */
function counterSql(column: "viewsCount" | "downloadsCount" | "upvotesCount" | "downvotesCount") {
  const [write] = counterWrites();
  const value = (write.data as Record<string, never>)[column];
  return new PgDialect().sqlToQuery(value).sql;
}

beforeEach(() => {
  db = createFakeDb();
  db.rows.academicResources = [note];
  db.updateResults.push([note], [note], [note], [note]);
  authUser = null;
  clearAnalyticsRateLimits();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("view and download counters on a note", () => {
  const counters = [
    { action: "VIEW", column: "viewsCount", dbColumn: "views_count", windowMinutes: 60 },
    { action: "DOWNLOAD", column: "downloadsCount", dbColumn: "downloads_count", windowMinutes: 10 },
  ] as const;

  it.each(counters)("counts the first $action from a visitor", async ({ action, column, dbColumn }) => {
    nextUpdateReturns({ [column]: note[column] + 1 });
    const res = await act(action, from("203.0.113.1"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, [column]: note[column] + 1 });
    expect(counterSql(column)).toContain(`"${dbColumn}" + 1`);
  });

  it.each(counters)("does not count a repeated $action from the same visitor", async ({ action, column }) => {
    await act(action, from("203.0.113.1"));
    const res = await act(action, from("203.0.113.1"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, [column]: note[column], deduplicated: true });
    expect(counterWrites()).toHaveLength(1);
  });

  it.each(counters)(
    "counts a $action again after $windowMinutes minutes",
    async ({ action, windowMinutes }) => {
      vi.useFakeTimers();
      await act(action, from("203.0.113.1"));
      vi.advanceTimersByTime(windowMinutes * MINUTE_MS - 1);
      await act(action, from("203.0.113.1"));
      expect(counterWrites()).toHaveLength(1);
      vi.advanceTimersByTime(1);
      await act(action, from("203.0.113.1"));
      expect(counterWrites()).toHaveLength(2);
    }
  );

  it("counts another visitor, another note and another action on their own", async () => {
    const answers = [
      await act("VIEW", from("203.0.113.1")),
      await act("VIEW", from("203.0.113.2")),
      await act("VIEW", from("203.0.113.1"), "note2"),
      await act("DOWNLOAD", from("203.0.113.1")),
    ];
    expect(answers.map((res) => res.status)).toEqual([200, 200, 200, 200]);
    expect(counterWrites()).toHaveLength(4);
  });

  it("knows a signed-in student by account, so a new network address adds nothing", async () => {
    authUser = { id: "user-me" };
    await act("VIEW", from("203.0.113.1"));
    const res = await act("VIEW", from("203.0.113.2"));
    expect(await res.json()).toMatchObject({ deduplicated: true });
    expect(counterWrites()).toHaveLength(1);
  });

  it("trusts Cloudflare's address over a forwarded header the visitor can invent", async () => {
    await act("VIEW", { "cf-connecting-ip": "203.0.113.1", ...from("198.51.100.1") });
    const res = await act("VIEW", { "cf-connecting-ip": "203.0.113.1", ...from("198.51.100.2") });
    expect(await res.json()).toMatchObject({ deduplicated: true });
    expect(counterWrites()).toHaveLength(1);
  });
});

describe("votes on a note", () => {
  const signIn = () => {
    authUser = { id: "user-me" };
  };

  it.each(["UPVOTE", "DOWNVOTE", "UNDO_UPVOTE", "UNDO_DOWNVOTE"])(
    "needs an account for %s",
    async (action) => {
      const res = await act(action);
      expect(res.status).toBe(401);
      expect(((await res.json()) as { error: string }).error).toContain("Authentication required");
      expect(db.writes).toHaveLength(0);
    }
  );

  it("stores the first upvote as one vote by this student", async () => {
    signIn();
    nextUpdateReturns({ upvotesCount: 16 });
    const res = await act("UPVOTE");
    expect(await res.json()).toMatchObject({ userVote: "UPVOTE", upvotesCount: 16, downvotesCount: 3 });
    expect(voteWrites()).toHaveLength(1);
    expect(voteWrites()[0]).toMatchObject({
      op: "insert",
      data: { resourceId: "note1", profileId: "me", voteType: "UPVOTE" },
    });
    expect(counterSql("upvotesCount")).toContain('"upvotes_count" + 1');
  });

  it.each(["UPVOTE", "DOWNVOTE"])("does not count a repeated %s", async (action) => {
    signIn();
    db.rows.academicResourceVotes = [{ id: "v1", voteType: action }];
    const res = await act(action);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      alreadyVoted: true,
      userVote: action,
      upvotesCount: 15,
      downvotesCount: 3,
    });
    expect(db.writes).toHaveLength(0);
  });

  it("moves a downvote to an upvote and corrects both counters in one update", async () => {
    signIn();
    db.rows.academicResourceVotes = [{ id: "v1", voteType: "DOWNVOTE" }];
    nextUpdateReturns({ upvotesCount: 16, downvotesCount: 2 });
    // The vote row is updated first; the route does not read that result.
    db.updateResults.unshift([]);
    const res = await act("UPVOTE");
    expect(await res.json()).toMatchObject({ userVote: "UPVOTE", upvotesCount: 16, downvotesCount: 2 });
    expect(voteWrites()).toHaveLength(1);
    expect(voteWrites()[0]).toMatchObject({ op: "update", data: { voteType: "UPVOTE" } });
    expect(counterWrites()).toHaveLength(1);
    expect(counterSql("upvotesCount")).toContain('"upvotes_count" + 1');
    expect(counterSql("downvotesCount")).toMatch(/^GREATEST\(0, .*"downvotes_count" - 1\)$/);
  });

  it("takes an upvote back once and never below zero", async () => {
    signIn();
    db.rows.academicResourceVotes = [{ id: "v1", voteType: "UPVOTE" }];
    nextUpdateReturns({ upvotesCount: 14 });
    const res = await act("UNDO_UPVOTE");
    expect(await res.json()).toMatchObject({ userVote: null, upvotesCount: 14 });
    expect(voteWrites().map((w) => w.op)).toEqual(["delete"]);
    expect(counterSql("upvotesCount")).toMatch(/^GREATEST\(0, .*"upvotes_count" - 1\)$/);
  });

  it("changes nothing when a student takes back an upvote they never gave", async () => {
    signIn();
    const res = await act("UNDO_UPVOTE");
    expect(await res.json()).toMatchObject({ userVote: null, upvotesCount: 15 });
    expect(db.writes).toHaveLength(0);
  });
});

describe("bad requests", () => {
  it("rejects an unknown action", async () => {
    const res = await act("SET_VIEWS_TO_MILLION");
    expect(res.status).toBe(400);
    expect(db.writes).toHaveLength(0);
  });

  it("answers 404 for a note that does not exist", async () => {
    db.rows.academicResources = [];
    const res = await act("VIEW");
    expect(res.status).toBe(404);
    expect(db.writes).toHaveLength(0);
  });
});
