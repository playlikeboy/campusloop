import { beforeEach, describe, expect, it, vi } from "vitest";
import { conversationParticipants, messages } from "@/server/db/schema";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
const profile = fakeProfile({ id: "me" });

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () => ({ ok: true, user: { id: "user-me" }, profile })),
}));
vi.mock("@/server/chat/chat-auth", () => ({ requireConversationParticipant: vi.fn(async () => true) }));
vi.mock("@/server/social/presence-server", () => ({ recordHeartbeat: vi.fn(async () => {}) }));

const { GET } = await import("./route");

beforeEach(() => {
  db = createFakeDb();
});

describe("GET /api/chat/[id]/messages", () => {
  it("moves only the reader's own read point (per-member unread in groups)", async () => {
    await GET(new Request("http://x/api/chat/g1/messages"), { params: Promise.resolve({ id: "g1" }) });
    const participantUpdate = db.writes.find((w) => w.op === "update" && w.table === conversationParticipants);
    expect(participantUpdate?.data).toEqual({ lastReadAt: expect.any(Date) });
    // The sender's "Seen" tick still comes from messages.read_at.
    expect(db.writes.some((w) => w.op === "update" && w.table === messages)).toBe(true);
  });
});
