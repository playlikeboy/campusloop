import { describe, expect, it } from "vitest";
import {
  buildFounderWelcome,
  buildOfficialWelcome,
  buildWelcomePost,
  firstName,
  shortCollege,
  type WelcomeFacts,
} from "./messages";

const COLLEGES = [
  "Birla Institute of Technology, Mesra",
  "National Institute of Technology, Tiruchirappalli",
  "Anna University",
  "Delhi Technological University",
  null,
];
const NAMES = ["riya sharma", "Aman Verma", "Zoya", "kunal", "Ananya Iyer", "Rahul K", "Sneha Patel", "Arjun"];
const INTERESTS = [["coding", "music"], ["cricket"], ["photography", "anime"], [], ["startups", "gaming"], ["reading"]];

function facts(i: number): WelcomeFacts {
  return {
    memberId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    displayName: NAMES[i % NAMES.length],
    collegeName: COLLEGES[i % COLLEGES.length],
    collegeSlug: null,
    branch: i % 3 === 0 ? null : ["CSE", "ECE", "Mechanical"][i % 3],
    year: i % 4 === 0 ? null : (i % 4),
    interests: INTERESTS[i % INTERESTS.length],
    collegeMembers: i % 2 ? 12 : 1,
  };
}

describe("welcome DM text", () => {
  it("is different for different members", () => {
    const official = new Set<string>();
    const founder = new Set<string>();
    for (let i = 0; i < 60; i++) {
      official.add(buildOfficialWelcome(facts(i)));
      founder.add(buildFounderWelcome(facts(i)));
    }
    expect(official.size).toBe(60);
    expect(founder.size).toBe(60);
  });

  it("is stable for the same member, so a retry sends the same text", () => {
    expect(buildOfficialWelcome(facts(7))).toBe(buildOfficialWelcome(facts(7)));
    expect(buildFounderWelcome(facts(7))).toBe(buildFounderWelcome(facts(7)));
  });

  it("the two senders never send the same message", () => {
    for (let i = 0; i < 20; i++) expect(buildOfficialWelcome(facts(i))).not.toBe(buildFounderWelcome(facts(i)));
  });

  it("uses the member's first name and never leaks placeholders", () => {
    for (let i = 0; i < 40; i++) {
      for (const text of [buildOfficialWelcome(facts(i)), buildFounderWelcome(facts(i))]) {
        expect(text).not.toMatch(/undefined|null|NaN|\$\{/);
        expect(text.length).toBeLessThan(900);
      }
    }
    expect(buildOfficialWelcome(facts(0))).toContain("Riya");
    expect(buildFounderWelcome(facts(1))).toContain("Aman");
  });

  it("only mentions a member count when there are real members to count", () => {
    const lonely = { ...facts(0), collegeMembers: 1 };
    expect(buildOfficialWelcome(lonely)).not.toMatch(/\b1 (people|students)\b/);
  });

  it("handles missing details", () => {
    const bare: WelcomeFacts = {
      memberId: "x",
      displayName: "",
      collegeName: null,
      collegeSlug: null,
      branch: null,
      year: null,
      interests: [],
      collegeMembers: 0,
    };
    expect(buildOfficialWelcome(bare)).toMatch(/there/);
    expect(buildFounderWelcome(bare)).toMatch(/Shaswat/);
  });
});

describe("welcome post", () => {
  it("tags the member, varies per member and never leaks placeholders", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const text = buildWelcomePost({ ...facts(i), username: `user${i}` });
      expect(text).toContain(`@user${i}`);
      expect(text).not.toMatch(/undefined|null|NaN|\$\{/);
      seen.add(text);
    }
    expect(seen.size).toBe(40);
  });
});

describe("welcome post buddy and links", () => {
  it("tags the buddy and links games and confessions", () => {
    const text = buildWelcomePost({
      ...facts(3),
      username: "newbie",
      buddy: { username: "oldtimer", displayName: "Old Timer", sameCollege: true },
    });
    expect(text).toContain("@oldtimer");
    expect(text).toContain("](/play/games)");
    expect(text).toContain("](/confessions)");
  });
  it("never tags the newcomer as their own buddy", () => {
    const text = buildWelcomePost({ ...facts(3), username: "same", buddy: { username: "same", displayName: null, sameCollege: false } });
    expect(text.match(/@same\b/g)?.length).toBe(1);
  });
});

describe("helpers", () => {
  it("firstName", () => {
    expect(firstName("riya sharma")).toBe("Riya");
    expect(firstName("  ")).toBe("there");
    expect(firstName("🙂")).toBe("there");
  });
  it("shortCollege", () => {
    expect(shortCollege("Birla Institute of Technology, Mesra")).toBe("Birla Institute of Technology");
    expect(shortCollege("CampusLoop Viewer Hub")).toBeNull();
    expect(shortCollege(null)).toBeNull();
    expect(shortCollege("International Institute of Information Technology, Hyderabad")).toBe("IIIT");
    expect(shortCollege("K.R. MANGALAM UNIVERSITY")).toBe("K.R. Mangalam University");
    expect(shortCollege("Thapar Institute of Engineering and Technology")).toBe("TIET");
  });
});
