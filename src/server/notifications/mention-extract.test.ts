import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/db", () => ({ getDb: vi.fn() }));

const { extractMentionUsernames } = await import("./notifications");

describe("extractMentionUsernames", () => {
  it("finds handles after spaces, brackets and punctuation", () => {
    expect(extractMentionUsernames("Say hi to Ammulu (@a27252217) 👋")).toEqual(["a27252217"]);
    expect(extractMentionUsernames("@Riya hey, also,@kunal_k!")).toEqual(["riya", "kunal_k"]);
  });
  it("ignores email addresses and dedupes", () => {
    expect(extractMentionUsernames("mail me at riya@gmail.com")).toEqual([]);
    expect(extractMentionUsernames("@a @A @a")).toEqual(["a"]);
  });
});
