import { describe, expect, it } from "vitest";
import { canSharePollResult, pollPercent, pollTotal } from "./result";
import { pollHeadline } from "./result-headline";

describe("pollPercent", () => {
  it("rounds to whole percents and is 0 without votes", () => {
    expect(pollPercent(2, 3)).toBe(67);
    expect(pollPercent(0, 0)).toBe(0);
    expect(pollTotal([{ votes: 2 }, { votes: 5 }])).toBe(7);
  });
});

describe("canSharePollResult", () => {
  it("waits for 3 votes, so one person's vote cannot be worked out", () => {
    expect(canSharePollResult({ total: 2, hasVoted: true, isWriter: true })).toBe(false);
    expect(canSharePollResult({ total: 3, hasVoted: true, isWriter: false })).toBe(true);
  });

  it("is for voters and the writer only", () => {
    expect(canSharePollResult({ total: 40, hasVoted: false, isWriter: false })).toBe(false);
    expect(canSharePollResult({ total: 40, hasVoted: false, isWriter: true })).toBe(true);
  });
});

describe("pollHeadline", () => {
  it("names the leading college and its lead", () => {
    expect(
      pollHeadline([
        { label: "BIT Mesra", votes: 11 },
        { label: "IIT Delhi", votes: 18 },
      ])
    ).toBe("IIT Delhi is ahead by 7 votes");
  });

  it("says a tie is a tie", () => {
    expect(
      pollHeadline([
        { label: "BIT Mesra", votes: 9 },
        { label: "IIT Delhi", votes: 9 },
      ])
    ).toBe("It's a tie");
    expect(
      pollHeadline([
        { label: "Tea", votes: 4 },
        { label: "Coffee", votes: 4 },
        { label: "Neither", votes: 1 },
      ])
    ).toBe("It's a tie at the top");
  });

  it("does not call a one vote lead a tie, even when both sides round to 50%", () => {
    expect(
      pollHeadline([
        { label: "A", votes: 201 },
        { label: "B", votes: 200 },
      ])
    ).toBe("A is ahead by 1 vote");
  });

  it("has nothing to say before the first vote", () => {
    expect(pollHeadline([{ label: "A", votes: 0 }, { label: "B", votes: 0 }])).toBeNull();
    expect(pollHeadline([])).toBeNull();
  });
});
