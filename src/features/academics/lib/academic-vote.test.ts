import { describe, expect, test } from "vitest";
import { applyVote } from "./academic-vote";

describe("applyVote", () => {
  test("adds a first vote", () => {
    expect(applyVote({ upvotes: 2, downvotes: 1, userVote: null }, "UP")).toEqual({
      upvotes: 3,
      downvotes: 1,
      userVote: "UP",
      action: "UPVOTE",
    });
  });

  test("moves a vote to the other side", () => {
    expect(applyVote({ upvotes: 3, downvotes: 1, userVote: "UP" }, "DOWN")).toEqual({
      upvotes: 2,
      downvotes: 2,
      userVote: "DOWN",
      action: "DOWNVOTE",
    });
  });

  test("takes the same vote back and never goes below zero", () => {
    expect(applyVote({ upvotes: 0, downvotes: 0, userVote: "UP" }, "UP")).toEqual({
      upvotes: 0,
      downvotes: 0,
      userVote: null,
      action: "UNDO_UPVOTE",
    });
  });
});
