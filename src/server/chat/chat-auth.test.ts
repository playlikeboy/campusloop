import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb } from "@/test/fake-db";

let db: FakeDb;
vi.mock("@/server/db", () => ({ getDb: () => db }));

const { clubLetsIn, requireConversationParticipant } = await import("./chat-auth");

const textOf = (condition: SQL): string => new PgDialect().sqlToQuery(condition).sql.replace(/\s+/g, " ");

beforeEach(() => {
  db = createFakeDb();
});

describe("requireConversationParticipant", () => {
  it("asks for the person's own row, and for the club behind the chat", async () => {
    db.rows.conversationParticipants = [{ id: "row" }];
    expect(await requireConversationParticipant("chat-1", "me")).toEqual({ id: "row" });
    const [[{ where }]] = db.query.conversationParticipants.findFirst.mock.calls as [[{ where: SQL }]];
    expect(new PgDialect().sqlToQuery(where).params).toEqual(["chat-1", "me"]);
    expect(textOf(where)).toContain(textOf(clubLetsIn()));
  });

  it("asks nothing without a chat or a person", async () => {
    expect(await requireConversationParticipant("", "me")).toBeNull();
    expect(await requireConversationParticipant("chat-1", "")).toBeNull();
    expect(db.query.conversationParticipants.findFirst).not.toHaveBeenCalled();
  });
});

describe("clubLetsIn", () => {
  it("shuts a club chat for the banned, and for people outside a club that is not public", () => {
    const text = textOf(clubLetsIn());
    expect(text).toContain("membership.status = 'BANNED'");
    expect(text).toContain("club.privacy <> 'PUBLIC'");
    expect(text).toContain("membership.status is distinct from 'ACTIVE'");
  });
});
