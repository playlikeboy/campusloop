import { describe, expect, it } from "vitest";
import { hidesAuthor, isConfession, stripHiddenAuthor } from "./confession-privacy";

const author = { id: "prof_1", username: "realname", displayName: "Real Name", avatarUrl: "a.png" };

describe("hidesAuthor", () => {
  it("hides anonymous posts and every confession", () => {
    expect(hidesAuthor({ isAnonymous: true, type: "NORMAL" })).toBe(true);
    expect(hidesAuthor({ isAnonymous: false, type: "CONFESSION" })).toBe(true);
    expect(hidesAuthor({ isAnonymous: false, type: "NORMAL" })).toBe(false);
    expect(isConfession(null)).toBe(false);
  });
});

describe("stripHiddenAuthor", () => {
  it("removes identity from a named confession", () => {
    const row = stripHiddenAuthor({
      type: "CONFESSION",
      isAnonymous: false,
      authorId: "prof_1",
      author,
      pseudonym: "anon_abc",
      socialContext: { actor: "friend" },
    });
    expect(row).toMatchObject({ isAnonymous: true, author: null, authorId: null, pseudonym: null, socialContext: null });
  });

  it("keeps the pseudonym of an anonymous non-confession post", () => {
    const row = stripHiddenAuthor({ type: "NORMAL", isAnonymous: true, authorId: "prof_1", author, pseudonym: "anon_abc" });
    expect(row.author).toBeNull();
    expect(row.authorId).toBeNull();
    expect(row.pseudonym).toBe("anon_abc");
  });

  it("leaves a named regular post alone", () => {
    const input = { type: "NORMAL", isAnonymous: false, authorId: "prof_1", author };
    expect(stripHiddenAuthor(input)).toBe(input);
  });
});
