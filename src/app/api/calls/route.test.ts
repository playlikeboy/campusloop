import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
let me = "me";
let blocked = false;
let stored: Map<string, string>;
let redisDown = false;

const guard = <T>(run: () => T): T => {
  if (redisDown) throw new Error("Redis is down");
  return run();
};
const redis = {
  get: vi.fn(async (key: string) => guard(() => stored.get(key) ?? null)),
  set: vi.fn(async (key: string, value: string) => guard(() => void stored.set(key, value))),
  del: vi.fn(async (key: string) => guard(() => void stored.delete(key))),
};

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/platform/redis", () => ({ getRedis: () => redis }));
vi.mock("@/server/social/blocks", () => ({ isBlockedEitherWay: vi.fn(async () => blocked) }));
vi.mock("@/server/auth/trust-server", () => ({ requireCapability: vi.fn(async () => null) }));
vi.mock("@/server/platform/user-behavior", () => ({ trackUserBehavior: vi.fn(async () => undefined) }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () => ({
    ok: true,
    user: { id: `user-${me}` },
    profile: fakeProfile({ id: me }),
  })),
}));

const calls = await import("./route");
const call = await import("./[callId]/route");

const RING_KEY = "user:them:incoming_call";
const ctx = { params: Promise.resolve({ callId: "call-1" }) };
const post = (body: unknown) => new Request("http://x/api", { method: "POST", body: JSON.stringify(body) });
const act = (body: unknown) => call.POST(post(body), ctx);
const sqlOf = (where: unknown) => new PgDialect().sqlToQuery(where as never);
const secondsAgo = (seconds: number) => new Date(Date.now() - seconds * 1000);

/** A call from "me" to "them". */
const row = (overrides = {}) => ({
  id: "call-1",
  callerId: "me",
  receiverId: "them",
  status: "CALLING",
  createdAt: new Date(),
  ...overrides,
});

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-01-10T10:00:00Z") });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  db = createFakeDb();
  me = "me";
  blocked = false;
  redisDown = false;
  stored = new Map();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("POST /api/calls", () => {
  const valid = { receiverId: "them", conversationId: "chat-1", type: "audio", context: "chat" };

  beforeEach(() => {
    db.rows.conversationParticipants = [{ userId: "me" }, { userId: "them" }];
  });

  it("rings the other member of the chat", async () => {
    const res = await calls.POST(post(valid));
    expect(res.status).toBe(200);
    expect(db.writes).toMatchObject([
      { op: "insert", data: { callerId: "me", receiverId: "them", status: "CALLING" } },
    ]);
    expect(JSON.parse(stored.get(RING_KEY)!)).toMatchObject({
      callId: "new-id",
      type: "audio",
      caller: { id: "me" },
    });
  });

  it("still works when Redis is down", async () => {
    redisDown = true;
    expect((await calls.POST(post(valid))).status).toBe(200);
  });

  it.each([
    ["no receiver", { receiverId: undefined }, 400],
    ["yourself", { receiverId: "me" }, 400],
    ["no chat", { conversationId: undefined }, 400],
    ["another context, which used to skip the chat check", { context: "random_loop" }, 400],
  ])("refuses %s", async (_name, change, status) => {
    expect((await calls.POST(post({ ...valid, ...change }))).status).toBe(status);
    expect(db.writes).toEqual([]);
  });

  it.each([["me"], ["them"]])("refuses when only %s is in the chat", async (userId) => {
    db.rows.conversationParticipants = [{ userId }];
    expect((await calls.POST(post(valid))).status).toBe(403);
    expect(stored.size).toBe(0);
  });

  it("refuses after a block", async () => {
    blocked = true;
    expect((await calls.POST(post(valid))).status).toBe(403);
    expect(db.writes).toEqual([]);
  });
});

describe("GET /api/calls", () => {
  it("answers from Redis without a query", async () => {
    me = "them";
    stored.set(RING_KEY, JSON.stringify({ callId: "call-1" }));
    await expect((await calls.GET()).json()).resolves.toEqual({ incomingCall: { callId: "call-1" } });
    expect(db.query.callSessions.findFirst).not.toHaveBeenCalled();
  });

  it("only looks for calls younger than 45 seconds in the database", async () => {
    me = "them";
    await expect((await calls.GET()).json()).resolves.toEqual({ incomingCall: null });
    const { sql, params } = sqlOf(db.query.callSessions.findFirst.mock.calls[0][0].where);
    expect(sql).toMatch(/"receiver_id" = .+"status" = .+"created_at" > /);
    expect(params).toEqual(["them", "CALLING", secondsAgo(45).toISOString()]);
  });

  it("falls back to the database when Redis is down", async () => {
    me = "them";
    redisDown = true;
    db.rows.callSessions = [row({ caller: { id: "me" }, type: "video" })];
    const body = await (await calls.GET()).json();
    expect(body.incomingCall).toMatchObject({ callId: "call-1", type: "video", caller: { id: "me" } });
  });
});

describe("GET /api/calls/[callId]", () => {
  it("only finds calls this person is in", async () => {
    expect((await call.GET(new Request("http://x"), ctx)).status).toBe(404);
    const { sql, params } = sqlOf(db.query.callSessions.findFirst.mock.calls[0][0].where);
    expect(sql).toMatch(/"id" = .+ and \(.*"caller_id" = .+ or .*"receiver_id" = /);
    expect(params).toEqual(["call-1", "me", "me"]);
  });

  it("shows an old unanswered call as missed", async () => {
    db.rows.callSessions = [row({ createdAt: secondsAgo(46) })];
    const body = await (await call.GET(new Request("http://x"), ctx)).json();
    expect(body.call.status).toBe("MISSED");
  });
});

describe("POST /api/calls/[callId]", () => {
  const accept = { action: "ACCEPT", receiverPeerId: "peer-2" };

  beforeEach(() => {
    db.rows.callSessions = [row()];
    stored.set(RING_KEY, JSON.stringify({ callId: "call-1" }));
  });

  it("changes nothing for someone who is not in the call", async () => {
    db.rows.callSessions = [];
    expect((await act({ action: "END" })).status).toBe(404);
    expect(db.writes).toEqual([]);
    expect(stored.has(RING_KEY)).toBe(true);
  });

  it("lets the receiver answer and stops the ringing", async () => {
    me = "them";
    expect((await act(accept)).status).toBe(200);
    expect(db.writes).toMatchObject([
      { op: "update", data: { status: "ACCEPTED", receiverPeerId: "peer-2" } },
    ]);
    expect(stored.has(RING_KEY)).toBe(false);
  });

  it("does not let the caller answer their own call", async () => {
    expect((await act(accept)).status).toBe(403);
    expect((await act({ action: "DECLINE" })).status).toBe(403);
    expect(db.writes).toEqual([]);
  });

  it("refuses an answer after the call has ended", async () => {
    me = "them";
    db.updateResults.push([]); // The conditional update matched no ringing call.
    const res = await act(accept);
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toEqual({ error: "This call has already ended." });
    expect(stored.has(RING_KEY)).toBe(false);
  });

  it.each([undefined, "", 5, "x".repeat(101)])("refuses the peer id %j", async (receiverPeerId) => {
    me = "them";
    expect((await act({ action: "ACCEPT", receiverPeerId })).status).toBe(400);
    expect(db.writes).toEqual([]);
  });

  it("refuses an answer after a block", async () => {
    me = "them";
    blocked = true;
    expect((await act(accept)).status).toBe(409);
    expect(db.writes).toEqual([]);
  });

  it.each([
    ["the caller giving up", "me", { action: "END", reason: "USER_HUNG_UP" }, "ENDED"],
    ["the ring time running out", "me", { action: "END", reason: "MISSED" }, "MISSED"],
    ["the receiver declining", "them", { action: "DECLINE" }, "DECLINED"],
  ])("clears the receiver's ringing on %s", async (_name, who, body, status) => {
    me = who;
    expect((await act(body)).status).toBe(200);
    expect(db.writes).toMatchObject([{ op: "update", data: { status } }]);
    expect(stored.has(RING_KEY)).toBe(false);
  });

  it("leaves a newer call to the same person ringing", async () => {
    stored.set(RING_KEY, JSON.stringify({ callId: "call-2" }));
    await act({ action: "END" });
    expect(stored.has(RING_KEY)).toBe(true);
  });

  it("refuses an unknown action", async () => {
    expect((await act({ action: "PAUSE" })).status).toBe(400);
  });
});
