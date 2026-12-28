import { describe, expect, it } from "vitest";
import { INDEXABLE_COMMENT_MIN_CHARS, isCommentIndexable } from "./public-comments";

const long = "x".repeat(INDEXABLE_COMMENT_MIN_CHARS);
const comment = { body: long, isAnonymous: false, status: "PUBLISHED" };
const post = { body: "A post", isAnonymous: false, isSeeded: false, type: "NORMAL", status: "PUBLISHED", communityId: null, scope: "GLOBAL" };

describe("isCommentIndexable", () => {
  it("allows a long named comment on a public named post", () => {
    expect(isCommentIndexable(comment, post)).toBe(true);
  });

  it("blocks short, anonymous or held comments", () => {
    expect(isCommentIndexable({ ...comment, body: "nice" }, post)).toBe(false);
    expect(isCommentIndexable({ ...comment, isAnonymous: true }, post)).toBe(false);
    expect(isCommentIndexable({ ...comment, status: "PENDING_REVIEW" }, post)).toBe(false);
  });

  it("blocks comments on confessions, anonymous, seeded, held, community or campus-only posts", () => {
    expect(isCommentIndexable(comment, { ...post, scope: "CAMPUS" })).toBe(false);
    expect(isCommentIndexable(comment, { ...post, type: "CONFESSION" })).toBe(false);
    expect(isCommentIndexable(comment, { ...post, isAnonymous: true })).toBe(false);
    expect(isCommentIndexable(comment, { ...post, isSeeded: true })).toBe(false);
    expect(isCommentIndexable(comment, { ...post, status: "PENDING_REVIEW" })).toBe(false);
    expect(isCommentIndexable(comment, { ...post, communityId: "c1" })).toBe(false);
    expect(isCommentIndexable(comment, null)).toBe(false);
  });
});
