import { describe, expect, it } from "vitest";
import { collegeInitials } from "./college-crest";

describe("collegeInitials", () => {
  it("skips little words, so universities of different cities look different", () => {
    expect(collegeInitials("University of Lagos")).toBe("UL");
    expect(collegeInitials("University of Ibadan")).toBe("UI");
    expect(collegeInitials("The Ohio State University")).toBe("OS");
  });

  it("falls back when there is nothing to use", () => {
    expect(collegeInitials("  ")).toBe("CL");
  });
});
