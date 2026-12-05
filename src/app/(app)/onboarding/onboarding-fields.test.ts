import { describe, expect, it } from "vitest";
import { cleanInterests, isValidDob, ONBOARDING_LIMITS, parseOnboardingFields } from "./onboarding-fields";

const NOW = new Date("2026-12-05T00:00:00Z");

describe("parseOnboardingFields", () => {
  it("clamps bio, course and branch lengths", () => {
    const r = parseOnboardingFields({ bio: "b".repeat(5000), course: "c".repeat(500), branch: ` ${"x".repeat(200)} ` }, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.bio).toHaveLength(ONBOARDING_LIMITS.BIO_MAX);
    expect(r.value.course).toHaveLength(ONBOARDING_LIMITS.COURSE_MAX);
    expect(r.value.branch).toHaveLength(ONBOARDING_LIMITS.BRANCH_MAX);
  });
  it("accepts a year of study in range and rejects anything else", () => {
    expect(parseOnboardingFields({ year: "3" }, NOW)).toMatchObject({ ok: true, value: { year: 3 } });
    expect(parseOnboardingFields({ year: "" }, NOW)).toMatchObject({ ok: true, value: { year: null } });
    for (const bad of ["0", "7", "2.5", "abc", "-1", "99999"]) {
      expect(parseOnboardingFields({ year: bad }, NOW).ok).toBe(false);
    }
  });
  it("validates the date of birth format and range", () => {
    expect(parseOnboardingFields({ dob: "2005-02-28" }, NOW)).toMatchObject({ ok: true, value: { dob: "2005-02-28" } });
    for (const bad of ["2005-02-30", "05-02-2005", "3000-01-01", "1900-01-01", "2020-01-01", "2005-02-28' or 1=1"]) {
      expect(parseOnboardingFields({ dob: bad }, NOW).ok).toBe(false);
    }
  });
});

describe("cleanInterests", () => {
  it("bounds count and length and drops non-strings and duplicates", () => {
    const many = JSON.stringify([...Array.from({ length: 100 }, (_, i) => `tag${i}`), 5, null]);
    expect(cleanInterests(many)).toHaveLength(ONBOARDING_LIMITS.INTERESTS_MAX);
    expect(cleanInterests(JSON.stringify(["a".repeat(500)]))[0]).toHaveLength(ONBOARDING_LIMITS.INTEREST_MAX_LENGTH);
    expect(cleanInterests(JSON.stringify(["Music", "music", 3, ""]))).toEqual(["Music"]);
    expect(cleanInterests("not json")).toEqual([]);
    expect(cleanInterests(JSON.stringify({ a: 1 }))).toEqual([]);
  });
});

describe("isValidDob", () => {
  it("handles leap years", () => {
    expect(isValidDob("2004-02-29", NOW)).toBe(true);
    expect(isValidDob("2005-02-29", NOW)).toBe(false);
  });
});
