import { describe, expect, it } from "vitest";

import { collegeSearchTokens, expandCollegeToken } from "./search";

describe("college search tokens", () => {
  it("splits, lowercases and drops stopwords", () => {
    expect(collegeSearchTokens("University of Oxford")).toEqual(["university", "oxford"]);
    expect(collegeSearchTokens("IIT, Bombay")).toEqual(["iit", "bombay"]);
    expect(collegeSearchTokens("of the")).toEqual(["of", "the"]);
  });

  it("expands abbreviations and old city names", () => {
    expect(expandCollegeToken("iit")).toContain("indian institute of technology");
    expect(expandCollegeToken("bombay")).toContain("mumbai");
    expect(expandCollegeToken("harvard")).toEqual(["harvard"]);
  });
});
