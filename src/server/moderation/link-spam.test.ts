import { describe, expect, it } from "vitest";
import {
  hasScamPhrase,
  isUnreviewableSpam,
  judgeMemberContent,
  MAX_WAITING_POSTS,
  needsSpamCheck,
  type RecentContent,
  summarizeLinks,
} from "./link-spam";

const NOW = new Date("2026-12-30T12:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
const post = (text: string, days = 1, status = "PUBLISHED"): RecentContent => ({
  kind: "post",
  text,
  status,
  createdAt: daysAgo(days),
});

describe("summarizeLinks", () => {
  it("sorts links by how well the site is known", () => {
    expect(
      summarizeLinks("a https://acme-hr.com/x b https://youtu.be/1 c https://telegra.ph/HR-12-30 d www.shop.example/a")
    ).toEqual({ other: ["acme-hr.com", "shop.example"], known: ["youtu.be"], flagged: ["telegra.ph"] });
  });

  it("ignores our own pages, uploads and media", () => {
    const text = "![me](https://i.ibb.co/a/b.jpg) https://campusloop.space/courses /api/files/r2/images/a.png https://i.redd.it/x.jpeg";
    expect(summarizeLinks(text)).toEqual({ other: [], known: [], flagged: [] });
  });

  it("treats universities and government sites as known", () => {
    const { known, other } = summarizeLinks("https://www.nitrkl.ac.in https://web.mit.edu https://swayam.gov.in https://ox.ac.uk https://anu.edu.au");
    expect(known).toHaveLength(5);
    expect(other).toEqual([]);
  });

  it("is not fooled by a trusted name inside another domain", () => {
    expect(summarizeLinks("https://youtube.com.evil.example/a https://notgithub.com").other).toEqual([
      "youtube.com.evil.example",
      "notgithub.com",
    ]);
  });

  it("reads the target of a markdown link", () => {
    expect(summarizeLinks("[notes](https://seller.example/buy)").other).toEqual(["seller.example"]);
  });

  it("sees links written without the usual https://", () => {
    expect(summarizeLinks("[Read this](//some-shop.example/a)").other).toEqual(["some-shop.example"]);
    expect(summarizeLinks("[Read this][1]\n\n[1]: //some-shop.example").other).toEqual(["some-shop.example"]);
    expect(summarizeLinks("https:/some-shop.example and https:\\\\other.example").other).toEqual([
      "some-shop.example",
      "other.example",
    ]);
    expect(summarizeLinks("https://youtube.com@some-shop.example").other).toEqual(["some-shop.example"]);
  });

  it("sees links hidden in HTML entities, which the page turns back into links", () => {
    for (const typed of [
      "https&#x3A;//some-shop.example",
      "https:&#x2F;&#x2F;some-shop.example",
      "htt[link]ps://some-shop.example",
    ]) {
      expect(needsSpamCheck(typed), typed).toBe(true);
    }
  });

  it("ignores addresses used in code examples", () => {
    expect(needsSpamCheck("Open http://localhost:3000 and https://api.example.com/v1")).toBe(false);
  });

  it("does not take tea in a clay pot for gambling", () => {
    expect(needsSpamCheck("Matka chai at the canteen is the best")).toBe(false);
    expect(needsSpamCheck("Teen patti on Diwali night, hostel common room")).toBe(false);
    expect(needsSpamCheck("Satta king result today")).toBe(true);
    expect(needsSpamCheck("Best teen patti app, cash out daily")).toBe(true);
  });

  it("does not take a commented-out line of code for a link", () => {
    expect(summarizeLinks("//console.log(total)\n// a note").other).toEqual([]);
  });

  it("returns nothing for text without links", () => {
    expect(summarizeLinks("Exam at 9.30 tomorrow, room F-12")).toEqual({ other: [], known: [], flagged: [] });
  });
});

describe("hasScamPhrase", () => {
  it.each([
    "Earn ₹5000 daily, DM me",
    "Guaranteed returns on USDT",
    "Part time job, 2 hours, contact on WhatsApp",
    "Get your betting ID today",
    "Buy instagram followers cheap",
    "Affordable SEO services for startups",
  ])("flags %s", (text) => expect(hasScamPhrase(text)).toBe(true));

  it.each([
    "I want to earn respect, not marks",
    "Our crypto lecture on hash functions was good",
    "Anyone know a part time job near campus?",
    "How do I get an education loan for my MTech?",
    "Following my friends to the fest",
  ])("leaves %s alone", (text) => expect(hasScamPhrase(text)).toBe(false));
});

describe("judgeMemberContent", () => {
  const seller = "Payroll made simple https://seller.example/blog";

  it("lets ordinary posts and a first link through", () => {
    expect(judgeMemberContent("sooo what's going on people", [], NOW)).toEqual({ action: "allow" });
    expect(judgeMemberContent(seller, [post("hello")], NOW)).toEqual({ action: "allow" });
  });

  it("holds the third unknown link in a week", () => {
    expect(judgeMemberContent(seller, [post(seller, 1), post(seller, 2)], NOW)).toEqual({
      action: "hold",
      reason: "too_many_links",
    });
  });

  it("counts links in deleted posts, so deleting does not reset the limit", () => {
    expect(judgeMemberContent(seller, [post(seller, 1, "DELETED"), post(seller, 2, "DELETED")], NOW).action).toBe("hold");
  });

  it("forgets links older than a week", () => {
    expect(judgeMemberContent(seller, [post(seller, 8), post(seller, 9)], NOW)).toEqual({ action: "allow" });
  });

  it("gives everyday sites a higher limit", () => {
    const video = "new video https://youtu.be/abc";
    const five = Array.from({ length: 5 }, (_, i) => post(video, i));
    expect(judgeMemberContent(video, five, NOW)).toEqual({ action: "allow" });
    expect(judgeMemberContent(video, [...five, post(video, 5)], NOW).action).toBe("hold");
  });

  it("always holds free page hosts, short links and scam wording", () => {
    expect(judgeMemberContent("read https://telegra.ph/HR-12-30", [], NOW)).toEqual({ action: "hold", reason: "flagged_site" });
    expect(judgeMemberContent("read https://bit.ly/3x", [], NOW)).toEqual({ action: "hold", reason: "flagged_site" });
    expect(judgeMemberContent("Earn money from your hostel room", [], NOW)).toEqual({ action: "hold", reason: "scam_wording" });
  });

  it("holds everything once a moderator has hidden two posts", () => {
    const hidden = [post("a", 3, "HIDDEN"), post("b", 4, "HIDDEN")];
    expect(judgeMemberContent("just a normal post", hidden, NOW)).toEqual({ action: "hold", reason: "hidden_before" });
  });

  it("refuses new posts while too many are waiting", () => {
    const waiting = Array.from({ length: MAX_WAITING_POSTS }, () => post("x", 1, "PENDING_REVIEW"));
    const verdict = judgeMemberContent("one more", waiting, NOW);
    expect(verdict.action).toBe("refuse");
    expect(verdict.action === "refuse" && verdict.message).toContain("5 posts waiting");
  });

  it("does not count waiting comments as waiting posts", () => {
    const comments: RecentContent[] = Array.from({ length: 8 }, () => ({ ...post("x", 1, "PENDING_REVIEW"), kind: "comment" }));
    expect(judgeMemberContent("hello", comments, NOW)).toEqual({ action: "allow" });
  });
});

describe("needsSpamCheck and isUnreviewableSpam", () => {
  it("skips the check for plain text", () => {
    expect(needsSpamCheck("nice one")).toBe(false);
    expect(needsSpamCheck("see https://github.com/a/b")).toBe(true);
  });

  it("allows everyday sites where nothing can be reviewed", () => {
    expect(isUnreviewableSpam("see https://github.com/a/b")).toBe(false);
    expect(isUnreviewableSpam("see https://seller.example")).toBe(true);
    expect(isUnreviewableSpam("Buy real followers")).toBe(true);
  });
});
