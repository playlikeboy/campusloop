import { describe, expect, it } from "vitest";
import type { CachedMessage } from "./chat-cache";
import { confirmSent, mergeServerPage, messageKey, prependOlder, withReaction } from "./chat-merge";

const ME = "me";
const THEM = "them";

/** Message `n` sent at minute `n`. */
function msg(n: number, over: Partial<CachedMessage> = {}): CachedMessage {
  const at = new Date(Date.UTC(2026, 0, 1, 10, n)).toISOString();
  return {
    id: `m${n}`,
    conversationId: "c1",
    senderId: n % 2 ? ME : THEM,
    body: `text ${n}`,
    readAt: null,
    reactions: [],
    createdAt: at,
    updatedAt: at,
    ...over,
  } as unknown as CachedMessage;
}

/** A fresh copy, like a new JSON response from the server. */
const fromServer = (list: CachedMessage[]) => JSON.parse(JSON.stringify(list)) as CachedMessage[];

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => msg(from + i));

describe("mergeServerPage", () => {
  it("returns the server page when nothing is on screen yet", () => {
    const server = range(1, 3);
    expect(mergeServerPage(undefined, server, 3)).toBe(server);
  });

  it("returns the same array when the poll brings nothing new", () => {
    const current = range(1, 5);
    expect(mergeServerPage(current, fromServer(current), 5)).toBe(current);
  });

  it("keeps older pages the reader loaded when a poll returns only the newest page", () => {
    const current = range(1, 6);
    const next = mergeServerPage(current, fromServer(range(4, 7)), 4);
    expect(next.map((m) => m.id)).toEqual(["m1", "m2", "m3", "m4", "m5", "m6", "m7"]);
    // Unchanged messages keep their identity, so memoized rows skip rendering.
    expect(next[0]).toBe(current[0]);
    expect(next[4]).toBe(current[4]);
  });

  it("replaces only the message that changed", () => {
    const current = range(1, 3);
    const server = fromServer(current);
    server[2] = { ...server[2], readAt: "2026-01-01T11:00:00.000Z" } as CachedMessage;
    const next = mergeServerPage(current, server, 3);
    expect(next[0]).toBe(current[0]);
    expect(next[1]).toBe(current[1]);
    expect(next[2]).not.toBe(current[2]);
    expect(next[2].readAt).toBe("2026-01-01T11:00:00.000Z");
  });

  it("drops everything else when the server page is the whole thread", () => {
    const current = range(1, 6);
    const next = mergeServerPage(current, fromServer(range(5, 6)), 4);
    expect(next.map((m) => m.id)).toEqual(["m5", "m6"]);
  });

  it("replaces the list when the server page does not overlap it", () => {
    const current = range(1, 4);
    const next = mergeServerPage(current, fromServer(range(10, 13)), 4);
    expect(next.map((m) => m.id)).toEqual(["m10", "m11", "m12", "m13"]);
  });

  it("drops a message the server no longer returns inside the page", () => {
    const current = range(1, 4);
    const next = mergeServerPage(current, fromServer([msg(1), msg(2), msg(4)]), 10);
    expect(next.map((m) => m.id)).toEqual(["m1", "m2", "m4"]);
  });

  it("keeps a message that is still being sent", () => {
    const temp = msg(9, { id: "temp-1", senderId: ME, body: "hello", optimistic: true });
    const current = [...range(1, 3), temp];
    const next = mergeServerPage(current, fromServer(range(1, 3)), 3);
    expect(next).toBe(current);
  });

  it("swaps a pending message for its saved copy without changing the React key", () => {
    const temp = msg(9, { id: "temp-1", senderId: ME, body: "hello", optimistic: true });
    const current = [...range(1, 3), temp];
    const saved = msg(5, { id: "real-1", senderId: ME, body: "hello" });
    const next = mergeServerPage(current, fromServer([...range(1, 3), saved]), 10);
    expect(next.map((m) => m.id)).toEqual(["m1", "m2", "m3", "real-1"]);
    expect(messageKey(next[3])).toBe("temp-1");
    expect(next[3].optimistic).toBeUndefined();
  });

  it("does not pair a pending message with an older message that has the same text", () => {
    const temp = msg(9, { id: "temp-1", senderId: ME, body: "ok", optimistic: true });
    const current = [msg(2), msg(3), temp];
    const olderTwin = msg(1, { senderId: ME, body: "ok" });
    const next = mergeServerPage(current, fromServer([olderTwin, msg(2), msg(3)]), 3);
    expect(next.map((m) => m.id)).toEqual(["m1", "m2", "m3", "temp-1"]);
  });
});

describe("confirmSent", () => {
  const temp = msg(9, { id: "temp-1", senderId: ME, body: "hello", optimistic: true });
  const saved = msg(5, { id: "real-1", senderId: ME, body: "hello" });

  it("replaces the optimistic copy in place and keeps its key", () => {
    const next = confirmSent([msg(1), temp, msg(2)], "temp-1", saved);
    expect(next.map((m) => m.id)).toEqual(["m1", "real-1", "m2"]);
    expect(messageKey(next[1])).toBe("temp-1");
  });

  it("does not duplicate a message a poll already delivered", () => {
    const delivered = { ...saved, clientKey: "temp-1" };
    expect(confirmSent([msg(1), delivered], "temp-1", saved).map((m) => m.id)).toEqual(["m1", "real-1"]);
    expect(confirmSent([msg(1), delivered, temp], "temp-1", saved).map((m) => m.id)).toEqual(["m1", "real-1"]);
  });

  it("appends the saved message when the optimistic copy is gone", () => {
    expect(confirmSent([msg(1)], "temp-1", saved).map((m) => m.id)).toEqual(["m1", "real-1"]);
    expect(confirmSent(undefined, "temp-1", saved).map((m) => m.id)).toEqual(["real-1"]);
  });
});

describe("prependOlder", () => {
  it("adds older messages above and skips ones already on screen", () => {
    const next = prependOlder(range(3, 5), range(1, 3));
    expect(next.map((m) => m.id)).toEqual(["m1", "m2", "m3", "m4", "m5"]);
  });
});

describe("withReaction", () => {
  it("adds, swaps and removes your one reaction without touching anyone else's", () => {
    const list = [msg(1, { reactions: [{ emoji: "A", userId: THEM }] }), msg(2)];
    const added = withReaction(list, "m1", "A", ME);
    expect(added?.[0].reactions).toEqual([
      { emoji: "A", userId: THEM },
      { emoji: "A", userId: ME },
    ]);
    expect(added?.[1]).toBe(list[1]);
    expect(withReaction(added, "m1", "B", ME)?.[0].reactions?.[1]).toEqual({ emoji: "B", userId: ME });
    expect(withReaction(added, "m1", "A", ME)?.[0].reactions).toEqual([{ emoji: "A", userId: THEM }]);
  });
});
