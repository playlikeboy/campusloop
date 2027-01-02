import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { autosavesToServer, clearLocalDraft, isOutdated, readLocalDraft, writeLocalDraft } from "./article-draft";

const draft = { title: "T", subtitle: "", content: "Body", coverImageUrl: "", category: "GENERAL", tags: [] };

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("autosavesToServer", () => {
  test("only new articles and drafts autosave, so a live article stays live", () => {
    expect(autosavesToServer(undefined)).toBe(true);
    expect(autosavesToServer("DRAFT")).toBe(true);
    expect(autosavesToServer("PUBLISHED")).toBe(false);
    expect(autosavesToServer("ARCHIVED")).toBe(false);
  });
});

describe("local drafts", () => {
  test("editing an article never becomes the new article draft", () => {
    writeLocalDraft("a1", draft);
    expect(readLocalDraft(null)).toBeNull();
    expect(readLocalDraft("a1")?.content).toBe("Body");
  });

  test("clearing an article also drops the new article copy of the same article only", () => {
    writeLocalDraft(null, { ...draft, articleId: "a1" });
    clearLocalDraft("a2");
    expect(readLocalDraft(null)?.articleId).toBe("a1");
    clearLocalDraft("a1");
    expect(readLocalDraft(null)).toBeNull();
  });
});

test("a copy is outdated once the article was saved somewhere else", () => {
  const savedAt = "2027-01-01T10:00:00.000Z";
  expect(isOutdated({ basedOn: savedAt }, savedAt)).toBe(false);
  expect(isOutdated({ basedOn: savedAt }, "2027-01-02T10:00:00.000Z")).toBe(true);
  expect(isOutdated({}, savedAt)).toBe(true);
});
