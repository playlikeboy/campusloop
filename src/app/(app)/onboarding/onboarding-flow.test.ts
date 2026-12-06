import { describe, expect, it } from "vitest";
import { onboardingDestination, onboardingScreens } from "./onboarding-flow";

describe("onboardingScreens", () => {
  it("gives course arrivals the short flow", () => {
    expect(onboardingScreens({ isMember: true, collegeStatus: "college", fromCourse: true })).toEqual(["you", "college"]);
    expect(onboardingScreens({ isMember: true, collegeStatus: "learner", fromCourse: true })).toEqual(["you", "college"]);
    expect(onboardingScreens({ isMember: false, collegeStatus: "college", fromCourse: true })).toEqual(["you"]);
  });

  it("ends learners after the profile", () => {
    expect(onboardingScreens({ isMember: true, collegeStatus: "learner", fromCourse: false })).toEqual(["you"]);
  });

  it("keeps the taste swipe for aspirants", () => {
    expect(onboardingScreens({ isMember: true, collegeStatus: "aspirant", fromCourse: false })).toEqual(["you", "taste"]);
  });

  it("keeps the full flow for college students", () => {
    const full = ["you", "taste", "follow", "post"];
    expect(onboardingScreens({ isMember: true, collegeStatus: "college", fromCourse: false })).toEqual(full);
    expect(onboardingScreens({ isMember: false, collegeStatus: "learner", fromCourse: false })).toEqual(full);
  });
});

describe("onboardingDestination", () => {
  const base = { isMember: true, fromCourse: false } as const;
  it("prefers the return path", () => {
    expect(onboardingDestination({ ...base, collegeStatus: "learner", returnTo: "/learn/cs50/l1" })).toBe("/learn/cs50/l1");
  });
  it("sends learners to courses", () => {
    expect(onboardingDestination({ ...base, collegeStatus: "learner", returnTo: null })).toBe("/courses");
  });
  it("sends everyone else to the feed", () => {
    expect(onboardingDestination({ ...base, collegeStatus: "college", returnTo: null })).toBe("/feeds");
    expect(onboardingDestination({ ...base, collegeStatus: "aspirant", returnTo: null })).toBe("/feeds");
    expect(onboardingDestination({ ...base, isMember: false, collegeStatus: "learner", returnTo: null })).toBe("/feeds");
  });
});
