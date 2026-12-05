import { describe, expect, it } from "vitest";
import { directKeyFor, groupCreateError, MAX_GROUP_PARTICIPANTS, openingMessageError } from "./chat-rules";

describe("directKeyFor", () => {
  it("is the same whichever side starts the chat", () => {
    expect(directKeyFor("b", "a")).toBe("a:b");
    expect(directKeyFor("a", "b")).toBe("a:b");
  });
  it("sorts like Postgres COLLATE \"C\" (byte order), matching the backfill", () => {
    expect(directKeyFor("Z1", "a1")).toBe("Z1:a1");
  });
});

describe("groupCreateError", () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `u${i}`);
  it("needs at least 2 members", () => {
    expect(groupCreateError({ allParticipantIds: ids(1), title: "x" })).toMatch(/at least 2/);
  });
  it(`caps members at ${MAX_GROUP_PARTICIPANTS}`, () => {
    expect(groupCreateError({ allParticipantIds: ids(50), title: "x" })).toBeNull();
    expect(groupCreateError({ allParticipantIds: ids(51), title: "x" })).toMatch(/at most 50/);
  });
  it("caps the title at 80 characters", () => {
    expect(groupCreateError({ allParticipantIds: ids(2), title: "t".repeat(80) })).toBeNull();
    expect(groupCreateError({ allParticipantIds: ids(2), title: "t".repeat(81) })).toMatch(/80/);
  });
  it("caps the opening message at 4000 characters", () => {
    expect(groupCreateError({ allParticipantIds: ids(2), title: "x", content: "m".repeat(4001) })).toMatch(/4000/);
  });
});

describe("openingMessageError", () => {
  it("accepts empty and normal messages, rejects over 4000", () => {
    expect(openingMessageError(undefined)).toBeNull();
    expect(openingMessageError("hi")).toBeNull();
    expect(openingMessageError("m".repeat(4001))).toMatch(/4000/);
  });
});
