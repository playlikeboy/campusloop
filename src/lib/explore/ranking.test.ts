import { describe, expect, it } from "vitest";
import { branchKey, countHashtags, plural, rankByTrend, rankStudyMaterial, shortAgo, trendScore } from "./ranking";

const now = new Date("2026-12-06T12:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);

describe("trendScore", () => {
  it("rewards engagement and decays with age", () => {
    const fresh = trendScore({ votes: 5, comments: 1 }, hoursAgo(1), now);
    const old = trendScore({ votes: 5, comments: 1 }, hoursAgo(48), now);
    expect(fresh).toBeGreaterThan(old);
  });

  it("weights comments above votes", () => {
    expect(trendScore({ votes: 0, comments: 3 }, hoursAgo(5), now)).toBeGreaterThan(
      trendScore({ votes: 3, comments: 0 }, hoursAgo(5), now)
    );
  });

  it("ignores negative counts and future timestamps", () => {
    const score = trendScore({ votes: -10, comments: -2 }, new Date(now.getTime() + 3_600_000), now);
    expect(score).toBeCloseTo(1 / 2 ** 1.5);
  });
});

describe("rankByTrend", () => {
  it("orders by score, keeps the limit and breaks ties by recency", () => {
    const rows = [
      { id: "quiet", votes: 0, comments: 0, createdAt: hoursAgo(30) },
      { id: "hot", votes: 20, comments: 6, createdAt: hoursAgo(10) },
      { id: "tieOld", votes: 1, comments: 0, createdAt: hoursAgo(3) },
      { id: "tieNew", votes: 1, comments: 0, createdAt: hoursAgo(3) },
    ];
    rows[3].createdAt = new Date(rows[2].createdAt.getTime() + 1);
    const ranked = rankByTrend(rows, 3, now).map((r) => r.id);
    expect(ranked[0]).toBe("hot");
    expect(ranked).toHaveLength(3);
    expect(ranked.indexOf("tieNew")).toBeLessThan(ranked.indexOf("tieOld"));
    expect(ranked).not.toContain("quiet");
  });
});

describe("countHashtags", () => {
  it("counts each tag once per post, case-insensitively", () => {
    const tags = countHashtags(["#Fest #fest #FEST tonight", "#fest and #hackathon", "#Hackathon"], 5);
    expect(tags).toEqual([
      { tag: "fest", count: 2 },
      { tag: "hackathon", count: 2 },
    ]);
  });

  it("skips numbers and one-letter tags, keeps Devanagari", () => {
    const tags = countHashtags(["#1 #2024 #a #होली", null, undefined, "#होली"], 5);
    expect(tags).toEqual([{ tag: "होली", count: 2 }]);
  });

  it("respects the limit", () => {
    expect(countHashtags(["#aa #bb #cc"], 2)).toHaveLength(2);
  });
});

describe("branchKey", () => {
  it("maps common spellings to one key", () => {
    expect(branchKey("Computer Science and Engineering")).toBe("cse");
    expect(branchKey("CSE")).toBe("cse");
    expect(branchKey("Electronics & Communication")).toBe("ece");
    expect(branchKey("ECE")).toBe("ece");
    expect(branchKey("Mechanical")).toBe("mech");
    expect(branchKey("CSE (AI/ML)")).toBe("ai");
  });

  it("treats catch-all values as no branch", () => {
    expect(branchKey("All")).toBeNull();
    expect(branchKey("")).toBeNull();
    expect(branchKey(null)).toBeNull();
  });
});

describe("rankStudyMaterial", () => {
  it("puts the viewer's branch first, then all-branch material, then the rest", () => {
    const rows = [
      { id: "mech", branch: "Mechanical", createdAt: hoursAgo(1) },
      { id: "all", branch: "All", createdAt: hoursAgo(2) },
      { id: "cseOld", branch: "Computer Science", createdAt: hoursAgo(50) },
      { id: "cseNew", branch: "CSE", createdAt: hoursAgo(5) },
    ];
    expect(rankStudyMaterial(rows, "Computer Science and Engineering", 4).map((r) => r.id)).toEqual([
      "cseNew",
      "cseOld",
      "all",
      "mech",
    ]);
  });

  it("falls back to all-branch material first when the viewer has no branch", () => {
    const rows = [
      { id: "mech", branch: "Mechanical", createdAt: hoursAgo(1) },
      { id: "all", branch: "All", createdAt: hoursAgo(2) },
    ];
    expect(rankStudyMaterial(rows, null, 2).map((r) => r.id)).toEqual(["all", "mech"]);
  });
});

describe("plural", () => {
  it("formats counts", () => {
    expect(plural(1, "post")).toBe("1 post");
    expect(plural(1200, "post")).toBe("1,200 posts");
    expect(plural(2, "story", "stories")).toBe("2 stories");
  });
});

describe("shortAgo", () => {
  it("compacts ages", () => {
    expect(shortAgo(new Date(now.getTime() - 20_000), now)).toBe("now");
    expect(shortAgo(hoursAgo(0.5), now)).toBe("30m");
    expect(shortAgo(hoursAgo(5), now)).toBe("5h");
    expect(shortAgo(hoursAgo(50), now)).toBe("2d");
    expect(shortAgo(hoursAgo(24 * 10), now)).toBe("26 Nov");
  });
});
