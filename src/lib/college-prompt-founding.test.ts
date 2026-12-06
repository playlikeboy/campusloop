import { describe, expect, it } from "vitest";
import { FOUNDING_CAMPUS_GOAL, foundingProgressLabel, isFoundingCampus, studentsHereLabel } from "./college-prompt";

describe("studentsHereLabel", () => {
  it("shows real counts", () => {
    expect(studentsHereLabel(38, "BIT Mesra")).toBe("38 students from BIT Mesra are here");
    expect(studentsHereLabel(1, "BIT Mesra")).toBe("1 student from BIT Mesra is here");
  });

  it("never shows zero, negative or broken counts", () => {
    expect(studentsHereLabel(0, "BIT Mesra")).toBeNull();
    expect(studentsHereLabel(-3, "BIT Mesra")).toBeNull();
    expect(studentsHereLabel(Number.NaN, "BIT Mesra")).toBeNull();
    expect(studentsHereLabel(2.5, "BIT Mesra")).toBeNull();
    expect(studentsHereLabel(null, "BIT Mesra")).toBeNull();
  });

  it("shortens long college names", () => {
    const long = "Birla Institute of Technology and Science Pilani, Hyderabad Campus, Telangana";
    expect(studentsHereLabel(4, long)).toBe("4 students from Birla Institute of Technology and Science Pilani are here");
  });
});

describe("founding campus", () => {
  it("is 1 or 2 real members", () => {
    expect(isFoundingCampus(0)).toBe(false);
    expect(isFoundingCampus(1)).toBe(true);
    expect(isFoundingCampus(2)).toBe(true);
    expect(isFoundingCampus(3)).toBe(false);
  });

  it("shows progress to the goal", () => {
    expect(FOUNDING_CAMPUS_GOAL).toBe(5);
    expect(foundingProgressLabel(2)).toBe("2 of 5 classmates here, invite more to get your campus going");
    expect(foundingProgressLabel(9)).toBe("5 of 5 classmates here, invite more to get your campus going");
  });
});
