import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
const profile = fakeProfile({ id: "me" });
const isBlockedEitherWay = vi.fn(async () => false);

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () => ({ ok: true, user: { id: "user-me" }, profile })),
}));
vi.mock("@/server/auth/trust-server", () => ({ requireCapability: vi.fn(async () => null) }));
vi.mock("@/server/social/blocks", () => ({ isBlockedEitherWay }));
vi.mock("@/server/platform/background", () => ({ runInBackground: vi.fn() }));
vi.mock("@/server/ai-buddy/chat", () => ({ handleBuddyChatMessage: vi.fn(async () => {}) }));
vi.mock("@/server/chat/chat-notifications", () => ({ notifyNewMessage: vi.fn(async () => {}) }));

const { GET, POST } = await import("./route");

const open = (body: Record<string, unknown>) =>
  POST(new Request("http://x/api/chat", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  db = createFakeDb();
  isBlockedEitherWay.mockReset().mockResolvedValue(false);
});

describe("POST /api/chat (direct)", () => {
  it("400s when you try to message yourself", async () => {
    const res = await open({ participantId: "me" });
    expect(res.status).toBe(400);
    expect(db.writes).toHaveLength(0);
  });

  it("reuses the thread found by direct_key instead of creating another", async () => {
    db.rows.userProfiles = [{ id: "them" }];
    db.rows.conversations = [{ id: "existing" }];
    const res = await open({ participantId: "them" });
    expect(((await res.json()) as { id: string }).id).toBe("existing");
    expect(db.writes.filter((w) => w.op === "insert")).toHaveLength(0);
  });

  it("creates one keyed DIRECT thread with both members", async () => {
    db.rows.userProfiles = [{ id: "them" }];
    db.query.conversations.findFirst.mockResolvedValue(undefined);
    db.selectResults.push([]); // no legacy unkeyed thread
    db.insertResults.push([{ id: "new-conv" }]);
    const res = await open({ participantId: "them" });
    expect(((await res.json()) as { id: string }).id).toBe("new-conv");
    const conv = db.writes.find((w) => w.op === "insert")?.data as { type: string; directKey: string };
    expect(conv).toEqual({ type: "DIRECT", directKey: "me:them" });
  });

  it("returns the winner's thread when a double click loses the insert race", async () => {
    db.rows.userProfiles = [{ id: "them" }];
    db.query.conversations.findFirst.mockResolvedValueOnce(undefined).mockResolvedValueOnce({ id: "winner" });
    db.selectResults.push([]);
    db.insertResults.push([]); // ON CONFLICT DO NOTHING returned no row
    const res = await open({ participantId: "them" });
    expect(((await res.json()) as { id: string }).id).toBe("winner");
    expect(db.writes.filter((w) => w.op === "insert")).toHaveLength(1);
  });

  it("caps the opening DM at 4000 characters", async () => {
    const res = await open({ participantId: "them", content: "x".repeat(4001) });
    expect(res.status).toBe(400);
  });
});

describe("POST /api/chat with members under 18", () => {
  const MINOR = `${new Date().getUTCFullYear() - 15}-01-01`;

  it("starts no chat with someone who does not follow back, and does not say why", async () => {
    db.rows.userProfiles = [{ id: "them", dob: MINOR, isAi: false }];
    db.rows.follows = [];
    const res = await open({ participantId: "them" });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "You can't message this person" });
    expect(db.writes).toHaveLength(0);
  });

  it("starts one when both follow each other", async () => {
    db.rows.userProfiles = [{ id: "them", dob: MINOR, isAi: false }];
    db.rows.follows = [{ id: "f1" }];
    db.query.conversations.findFirst.mockResolvedValue(undefined);
    db.selectResults.push([]);
    db.insertResults.push([{ id: "new-conv" }]);
    expect((await open({ participantId: "them" })).status).toBe(200);
  });

  it("keeps a chat they already have", async () => {
    db.rows.userProfiles = [{ id: "them", dob: MINOR, isAi: false }];
    db.rows.conversations = [{ id: "existing" }];
    expect((await open({ participantId: "them" })).status).toBe(200);
  });

  it("adds none of them to a group", async () => {
    db.rows.userProfiles = [{ id: "me" }, { id: "them" }];
    db.query.userProfiles.findFirst.mockResolvedValue({ id: "them", dob: MINOR, isAi: false });
    const res = await open({ type: "GROUP", participantIds: ["them"] });
    expect(res.status).toBe(403);
    expect(db.writes).toHaveLength(0);
  });
});

describe("POST /api/chat (group)", () => {
  it("caps groups at 50 members", async () => {
    const participantIds = Array.from({ length: 50 }, (_, i) => `u${i}`);
    const res = await open({ type: "GROUP", participantIds });
    expect(res.status).toBe(400);
  });

  it("caps the group name at 80 characters", async () => {
    const res = await open({ type: "GROUP", participantIds: ["a"], title: "t".repeat(81) });
    expect(res.status).toBe(400);
  });

  it("caps the opening group message at 4000 characters", async () => {
    const res = await open({ type: "GROUP", participantIds: ["a"], content: "x".repeat(4001) });
    expect(res.status).toBe(400);
  });
});

describe("GET /api/chat", () => {
  it("counts community members in SQL and never loads their profiles", async () => {
    db.rows.conversationParticipants = [{ conversationId: "comm", userId: "me" }];
    db.rows.conversations = [
      { id: "comm", type: "COMMUNITY", communityId: "c1", title: null, community: { name: "Big" }, messages: [], createdAt: new Date() },
    ];
    db.selectResults.push([{ conversationId: "comm", count: 4 }], [{ conversationId: "comm", count: 2400 }]);
    const res = await GET();
    const [conv] = (await res.json()) as { unreadCount: number; otherParticipant: { membersCount: number } }[];
    expect(conv.otherParticipant.membersCount).toBe(2400);
    expect(conv.unreadCount).toBe(4);
    // Only the caller's own participations were loaded, never the community's member list.
    expect(db.query.conversationParticipants.findMany).toHaveBeenCalledTimes(1);
  });
});
