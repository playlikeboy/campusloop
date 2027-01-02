import { describe, expect, it } from "vitest";
import { getDraft, restoreDraft, setDraft } from "./chat-drafts";

describe("chat drafts", () => {
  it("keeps one draft per chat and forgets an emptied one", () => {
    setDraft("me:a", "hello");
    setDraft("me:b", "other");
    expect(getDraft("me:a")).toBe("hello");
    setDraft("me:a", "");
    expect(getDraft("me:a")).toBe("");
    expect(getDraft("me:b")).toBe("other");
  });

  it("puts failed messages back in the order they were sent, after new typing", () => {
    restoreDraft("me:c", "first");
    restoreDraft("me:c", "second");
    expect(getDraft("me:c")).toBe("first\nsecond");
  });
});
