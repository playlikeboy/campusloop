import { beforeEach, describe, expect, it, vi } from "vitest";
import { conversationParticipants, conversations } from "@/server/db/schema";
import { createFakeDb, type FakeDb } from "@/test/fake-db";

let db: FakeDb;
vi.mock("@/server/db", () => ({ getDb: () => db }));

const { findOrCreateDirectConversation } = await import("./direct-conversation");

beforeEach(() => {
  db = createFakeDb();
});

describe("findOrCreateDirectConversation", () => {
  it("reuses the keyed thread for the pair", async () => {
    db.rows.conversations = [{ id: "conv-1" }];
    expect(await findOrCreateDirectConversation("b", "a")).toEqual({ id: "conv-1", created: false });
    expect(db.writes).toHaveLength(0);
  });

  it("keys a legacy unkeyed thread instead of making a second one", async () => {
    db.selectResults.push([{ id: "legacy" }]);
    expect(await findOrCreateDirectConversation("a", "b")).toEqual({ id: "legacy", created: false });
    expect(db.writes).toEqual([{ op: "update", table: conversations, data: { directKey: "a:b" } }]);
  });

  it("creates a new thread with the sorted pair key, whichever side starts it", async () => {
    const result = await findOrCreateDirectConversation("zed", "amy");
    expect(result?.created).toBe(true);
    const insert = db.writes.find((w) => w.table === conversations);
    expect(insert?.data).toEqual({ type: "DIRECT", directKey: "amy:zed" });
    const members = db.writes.find((w) => w.table === conversationParticipants);
    expect(members?.data).toHaveLength(2);
  });
});
