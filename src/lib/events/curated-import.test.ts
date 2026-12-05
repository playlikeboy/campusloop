import { describe, expect, it } from "vitest";

import {
  type CuratedEvent,
  canonicalUrl,
  finalDescription,
  findDuplicate,
  istDate,
  titleKey,
  validateCurated,
} from "./curated-import";

const base: CuratedEvent = {
  key: "techfest-iit-bombay-2026",
  title: "Techfest 2026, IIT Bombay",
  description:
    "Techfest is the annual science and technology festival of IIT Bombay, with robotics, coding and design competitions, exhibitions and talks over three days.",
  eventType: "FEST",
  mode: "OFFLINE",
  clubName: "Techfest, IIT Bombay",
  startDate: "2026-12-27",
  endDate: "2026-12-29",
  sourceUrl: "https://techfest.org/",
};

describe("istDate", () => {
  it("stores midnight IST as 18:30 UTC the day before", () => {
    expect(istDate("2026-12-27").toISOString()).toBe("2026-12-26T18:30:00.000Z");
  });
  it("gives 23:59:59 IST for end of day", () => {
    expect(istDate("2026-12-29", true).toISOString()).toBe("2026-12-29T18:29:59.000Z");
  });
  it("rejects malformed and impossible dates", () => {
    expect(() => istDate("27-12-2026")).toThrow();
    expect(() => istDate("2027-02-30")).toThrow();
  });
});

describe("titleKey", () => {
  it("ignores years, apostrophe years and punctuation", () => {
    expect(titleKey("Waves '26: BITS Goa")).toBe(titleKey("Waves 2026 — BITS Goa"));
    expect(titleKey("hackaTUM 2026")).toBe("hackatum");
  });
});

describe("canonicalUrl", () => {
  it("drops www, tracking params, hash and trailing slash", () => {
    expect(canonicalUrl("https://www.Techfest.org/?utm_source=x#top")).toBe("https://techfest.org");
  });
  it("rejects non-https", () => {
    expect(canonicalUrl("http://sunhacks.io/")).toBe("");
    expect(canonicalUrl("not a url")).toBe("");
  });
});

describe("validateCurated", () => {
  it("accepts a complete record", () => {
    expect(validateCurated(base)).toEqual([]);
  });
  it("flags bad key, short description, reversed dates and late deadline", () => {
    const errors = validateCurated({
      ...base,
      key: "Bad Key",
      description: "short",
      startDate: "2027-01-10",
      endDate: "2027-01-05",
      registrationDeadline: "2027-02-01",
    });
    expect(errors).toEqual(
      expect.arrayContaining([
        "key must be a kebab-case slug",
        "description under 120 chars",
        "endDate before startDate",
        "registrationDeadline after endDate",
      ])
    );
  });
});

describe("findDuplicate", () => {
  const existing = [
    { id: "a", slug: "techfest-2026-iit-bombay", title: "Techfest 2026", startDate: new Date("2026-12-26T18:30:00Z") },
    { id: "b", slug: "hackatum-2026-a89cf9", title: "hackaTUM 2026", startDate: new Date("2026-11-26T18:30:00Z") },
  ];
  it("matches by slug or updatesSlug", () => {
    expect(findDuplicate({ ...base, key: "x", updatesSlug: "hackatum-2026-a89cf9" }, existing)?.id).toBe("b");
  });
  it("matches the same title within 120 days", () => {
    expect(findDuplicate({ ...base, title: "Techfest '26" }, existing)?.id).toBe("a");
  });
  it("does not match the same title a year apart", () => {
    expect(findDuplicate({ ...base, title: "Techfest 2027", startDate: "2027-12-27", endDate: "2027-12-29" }, existing)).toBeNull();
  });
});

describe("finalDescription", () => {
  it("adds a tentative note only for tentative dates", () => {
    expect(finalDescription(base)).toBe(base.description);
    expect(finalDescription({ ...base, datesTentative: true })).toMatch(/Dates are tentative/);
  });
});
