import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CachedMessage } from "./chat-cache";
import { buildReplyBody, formatInboxTime, messageKind, splitQuote } from "./chat-format";

const msg = (body: string) => ({ body }) as CachedMessage;

describe("messageKind", () => {
  it("treats a bare file link as a file", () => {
    expect(messageKind("https://files.test/a.pdf")).toBe("document");
    expect(messageKind("https://files.test/a.mp4?x=1")).toBe("video");
    expect(messageKind("/api/files/r2/audio/abc")).toBe("voice");
    expect(messageKind("https://img.test/a.png")).toBe("image");
    expect(messageKind("![document:My notes.pdf:120](https://files.test/a)")).toBe("document");
  });

  it("keeps text that only mentions a file as text", () => {
    expect(messageKind("send me notes.pdf")).toBe("text");
    expect(messageKind("notes.pdf")).toBe("text");
    expect(messageKind("Read this first https://files.test/a.pdf")).toBe("text");
    expect(messageKind("https://a.test/x look at this.png")).toBe("text");
    expect(messageKind("> https://files.test/a.pdf\n\nthanks")).toBe("text");
  });
});

describe("buildReplyBody", () => {
  it("quotes a short message as it is, and cuts a long one", () => {
    expect(buildReplyBody(msg("hi"), "yo")).toBe("> hi\n\nyo");
    expect(buildReplyBody(msg("a".repeat(80)), "yo")).toBe(`> ${"a".repeat(60)}...\n\nyo`);
  });

  it("quotes the words of a reply, not what it quoted", () => {
    const body = buildReplyBody(msg("> first\n\nsecond"), "third");
    expect(splitQuote(body)).toEqual({ quote: "second", text: "third" });
  });

  it("names media instead of quoting its link", () => {
    expect(buildReplyBody(msg("https://img.test/a.png"), "nice")).toBe("> Photo\n\nnice");
  });
});

describe("formatInboxTime", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 18, 9, 0));
  });
  afterEach(() => vi.useRealTimers());

  it("counts calendar days", () => {
    expect(formatInboxTime(new Date(2026, 10, 18, 8, 55))).toBe("5m");
    expect(formatInboxTime(new Date(2026, 10, 17, 0, 5))).toBe("Yesterday");
    expect(formatInboxTime(new Date(2026, 10, 16, 23, 0))).toBe("2d");
  });
});
