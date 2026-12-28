import { describe, expect, it } from "vitest";
import {
  collegeFacts,
  collegeFaqs,
  collegeMetaDescription,
  collegeMetaTitle,
  collegeShortName,
  collegeSummary,
  isCollegeIndexable,
} from "./college-facts";

const base = {
  name: "Birla Institute of Technology, Mesra",
  district: "Ranchi",
  state: "Jharkhand",
  yearOfEstablishment: 1955,
  nirfRank: 53,
  aisheCode: "U-0205",
  locationType: "Urban",
  websiteHost: "bitmesra.ac.in",
  emailDomains: ["bitmesra.ac.in"],
  studentCount: 67,
  postCount: 120,
  noteCount: 25,
};

describe("college facts", () => {
  it("shortens the name at the first comma", () => {
    expect(collegeShortName(base.name)).toBe("Birla Institute of Technology");
  });

  it("lists only facts that exist and hides system AISHE codes", () => {
    expect(collegeFacts(base).map((f) => f.label)).toEqual([
      "Location",
      "Established",
      "NIRF rank",
      "Campus type",
      "AISHE code",
      "Website",
      "Student email",
    ]);
    const bare = collegeFacts({
      ...base,
      district: null,
      state: null,
      yearOfEstablishment: null,
      nirfRank: null,
      aisheCode: "SYSTEM-VIEWER-HUB",
      locationType: null,
      websiteHost: null,
      emailDomains: [],
    });
    expect(bare).toEqual([]);
  });

  it("says India only for Indian colleges when the city is unknown", () => {
    const unknownPlace = { ...base, district: null, state: null };
    expect(collegeSummary({ ...unknownPlace, countryCode: "IN" })).toContain("is a college in India");
    expect(collegeSummary({ ...unknownPlace, countryCode: "NG", country: "Nigeria" })).toContain("is a college in Nigeria");
    expect(collegeSummary({ ...unknownPlace, countryCode: null })).not.toContain("India");
  });

  it("writes FAQ answers from real numbers", () => {
    const faqs = collegeFaqs(base);
    expect(faqs).toHaveLength(4);
    expect(faqs[0].a).toContain("@bitmesra.ac.in");
    expect(faqs[2].a).toContain("25 notes");
    expect(collegeFaqs({ ...base, noteCount: 0, emailDomains: [] })[2].a).toMatch(/^Not yet/);
  });

  it("summarises a college without a description, with no invented numbers", () => {
    expect(collegeSummary(base)).toContain("67 of its students are on CampusLoop");
    const empty = collegeSummary({ ...base, studentCount: 0, nirfRank: null });
    expect(empty).not.toMatch(/\d+ of its students/);
    expect(empty).not.toContain("NIRF");
  });
});

describe("college search metadata", () => {
  it("keeps titles within 47 characters (60 with the site name)", () => {
    expect(collegeMetaTitle(base)).toBe("Birla Institute of Technology, Mesra (Ranchi)");
    const long = collegeMetaTitle({ name: "Shri Mata Vaishno Devi University of Advanced Research", state: "J&K" });
    expect(long.length).toBeLessThanOrEqual(47);
    expect(collegeMetaTitle({ name: "IIT Delhi", district: "New Delhi" })).toBe(
      "IIT Delhi (New Delhi): notes, PYQs and students"
    );
  });

  it("keeps the campus so same-name colleges stay distinct", () => {
    const mesra = collegeMetaTitle(base);
    const patna = collegeMetaTitle({ ...base, name: "Birla Institute of Technology, Patna", district: "Patna" });
    expect(mesra).toContain("Mesra");
    expect(patna).toContain("Patna");
    expect(patna).not.toContain("(Patna)");
    const long = collegeMetaTitle({ name: "Sri Venkateswara College of Engineering and Technology, Chittoor" });
    expect(long.endsWith(", Chittoor")).toBe(true);
    expect(long.length).toBeLessThanOrEqual(47);
    expect(collegeMetaTitle({ name: "Amity University, Sector 125, Noida", state: "UP" })).toBe(
      "Amity University, Sector 125: notes and PYQs"
    );
  });

  it("describes only what exists, within 155 characters", () => {
    const text = collegeMetaDescription(base);
    expect(text).toContain("25 free notes and PYQs");
    expect(text).toContain("@bitmesra.ac.in");
    expect(text.length).toBeLessThanOrEqual(155);
    const empty = collegeMetaDescription({ ...base, noteCount: 0, postCount: 0, nirfRank: null });
    expect(empty).not.toMatch(/\d+ (free notes|student posts)/);
  });

  it("indexes a college only when it has content or a rank", () => {
    const none = { studentCount: 0, postCount: 0, noteCount: 0, nirfRank: null };
    expect(isCollegeIndexable(none)).toBe(false);
    expect(isCollegeIndexable({ ...none, studentCount: 4, postCount: 2, noteCount: 2 })).toBe(false);
    expect(isCollegeIndexable({ ...none, studentCount: 5 })).toBe(true);
    expect(isCollegeIndexable({ ...none, postCount: 3 })).toBe(true);
    expect(isCollegeIndexable({ ...none, noteCount: 3 })).toBe(true);
    expect(isCollegeIndexable({ ...none, nirfRank: 53 })).toBe(true);
    expect(isCollegeIndexable({ ...none, description: "x".repeat(200) })).toBe(true);
    expect(isCollegeIndexable({ ...none, description: "Short blurb." })).toBe(false);
  });
});
