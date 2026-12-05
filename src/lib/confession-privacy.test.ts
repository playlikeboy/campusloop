import { describe, expect, it } from "vitest";
import {
  hidesAuthor,
  hidesCommentActor,
  isConfession,
  publicAuthorFields,
  publicAuthorLabel,
  publicCommentAuthorLabel,
  stripHiddenAuthor,
} from "./confession-privacy";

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

describe("hidesCommentActor", () => {
  const confession = { type: "CONFESSION" };
  it("hides anonymous comments everywhere", () => {
    expect(hidesCommentActor({ post: { type: "NORMAL" }, commenterId: "a", postAuthorId: "b", commentIsAnonymous: true })).toBe(true);
  });
  it("hides the confessor commenting on their own confession", () => {
    expect(hidesCommentActor({ post: confession, commenterId: "a", postAuthorId: "a", commentIsAnonymous: false })).toBe(true);
  });
  it("names other commenters and the author of an ordinary post", () => {
    expect(hidesCommentActor({ post: confession, commenterId: "a", postAuthorId: "b", commentIsAnonymous: false })).toBe(false);
    expect(hidesCommentActor({ post: confession, commenterId: "a", postAuthorId: null, commentIsAnonymous: false })).toBe(false);
    expect(hidesCommentActor({ post: { type: "NORMAL" }, commenterId: "a", postAuthorId: "a", commentIsAnonymous: false })).toBe(false);
  });
});

describe("publicAuthorFields / labels", () => {
  it("drops the author and pseudonym of a named confession", () => {
    const fields = publicAuthorFields({ type: "CONFESSION", isAnonymous: false, pseudonym: "anon_abc", author });
    expect(fields).toEqual({ isAnonymous: true, pseudonym: "Anonymous", author: null });
    expect(publicAuthorLabel({ type: "CONFESSION", isAnonymous: false, author })).toBe("Anonymous");
  });
  it("keeps the pseudonym of an anonymous post and the author of a named post", () => {
    expect(publicAuthorFields({ type: "NORMAL", isAnonymous: true, pseudonym: "anon_abc", author }).pseudonym).toBe("anon_abc");
    expect(publicAuthorFields({ type: "NORMAL", isAnonymous: false, author }).author).toBe(author);
    expect(publicAuthorLabel({ type: "NORMAL", isAnonymous: false, author })).toBe("Real Name");
  });
  it("never names a commenter under a confession", () => {
    expect(publicCommentAuthorLabel({ type: "CONFESSION" }, { isAnonymous: false, author })).toBe("Anonymous");
    expect(publicCommentAuthorLabel({ type: "NORMAL" }, { isAnonymous: false, author })).toBe("Real Name");
    expect(publicCommentAuthorLabel({ type: "NORMAL" }, { isAnonymous: true, pseudonym: "anon_x", author })).toBe("anon_x");
  });
});
