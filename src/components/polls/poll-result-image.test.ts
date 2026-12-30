import { describe, expect, it } from "vitest";
import { pollResultContent } from "./poll-result-image";

const OPTIONS = [
  { label: "Yes", votes: 3 },
  { label: "No", votes: 1 },
];

const POLL = {
  id: "abc",
  body: "Best **canteen** on campus?\n\n![Image](https://i.ibb.co/x/y.jpg)\n\n#Food #Campus",
  scope: "CAMPUS",
  institution: { name: "Birla Institute of Technology, Mesra" },
};

describe("pollResultContent", () => {
  it("keeps the question and drops formatting, photos and trailing tags", () => {
    expect(pollResultContent(POLL, OPTIONS).question).toBe("Best canteen on campus?");
  });

  it("names the college on a campus poll only", () => {
    expect(pollResultContent(POLL, OPTIONS).college).toBe("BIT Mesra");
    expect(pollResultContent({ ...POLL, scope: "GLOBAL" }, OPTIONS).college).toBeNull();
  });

  it("never carries the writer, named or anonymous", () => {
    const post = { ...POLL, isAnonymous: true, pseudonym: "quiet_owl", author: { displayName: "Riya Sen", username: "riya" } };
    const content = JSON.stringify(pollResultContent(post, OPTIONS));
    expect(content).not.toMatch(/riya|sen|quiet_owl/i);
    expect(Object.keys(pollResultContent(post, OPTIONS)).sort()).toEqual(["college", "link", "options", "question"]);
  });

  it("links to the poll without a referral name", () => {
    expect(pollResultContent(POLL, OPTIONS).link).toBe("https://campusloop.space/post/abc");
  });

  it("falls back when a poll is only a photo", () => {
    expect(pollResultContent({ ...POLL, body: "![Image](https://i.ibb.co/x/y.jpg)" }, OPTIONS).question).toBe("Campus poll");
  });
});
