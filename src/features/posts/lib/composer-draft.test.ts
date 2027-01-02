import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearDraft, readDraft, type SavedDraft, textToDoc, writeDraft } from "./composer-draft";

const DAY_MS = 24 * 60 * 60 * 1000;

function makeDraft(overrides: Partial<SavedDraft> = {}): SavedDraft {
  return { text: "hello", type: "NORMAL", savedAt: Date.now(), ...overrides };
}

describe("textToDoc", () => {
  it("keeps paragraphs and single line breaks", () => {
    expect(textToDoc("one\ntwo\n\nthree")).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "one" }, { type: "hardBreak" }, { type: "text", text: "two" }],
        },
        { type: "paragraph", content: [{ type: "text", text: "three" }] },
      ],
    });
  });

  it("treats angle brackets as text, not as a tag", () => {
    expect(textToDoc("if a <b> c").content[0].content).toEqual([{ type: "text", text: "if a <b> c" }]);
  });

  it("never makes an empty text node, which the editor refuses", () => {
    expect(textToDoc("").content).toEqual([{ type: "paragraph", content: [] }]);
    expect(textToDoc("a\n\n\n\nb").content[1]).toEqual({ type: "paragraph", content: [] });
  });
});

describe("saved draft", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("remembers that the draft was anonymous", () => {
    const draft = makeDraft({ anonymous: true });
    expect(writeDraft(draft)).toBe(true);
    expect(readDraft()).toEqual(draft);
    clearDraft();
    expect(readDraft()).toBeNull();
  });

  it("drops a draft older than a week", () => {
    writeDraft(makeDraft({ savedAt: Date.now() - 8 * DAY_MS }));
    expect(readDraft()).toBeNull();
  });
});
