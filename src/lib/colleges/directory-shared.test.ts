import { describe, expect, it } from "vitest";
import { collegesHref, directoryPlace } from "./directory-shared";

describe("collegesHref", () => {
  it("returns the bare directory when nothing is filtered", () => {
    expect(collegesHref({})).toBe("/colleges");
    expect(collegesHref({ page: 1, state: "ALL", country: null })).toBe("/colleges");
  });

  it("links to one country", () => {
    expect(collegesHref({ country: "NG" })).toBe("/colleges?country=NG");
  });

  it("keeps the country when paging, so page 2 stays its own canonical", () => {
    expect(collegesHref({ country: "US", page: 2 })).toBe("/colleges?country=US&page=2");
  });

  it("combines a state with its country", () => {
    expect(collegesHref({ state: "North Carolina", country: "US" })).toBe("/colleges?state=North+Carolina&country=US");
  });
});

describe("directoryPlace", () => {
  it("names the state and its country", () => {
    expect(directoryPlace("Texas", "US")).toBe("Texas, United States");
  });

  it("keeps Indian states and whole countries as they were", () => {
    expect(directoryPlace("Delhi", null)).toBe("Delhi");
    expect(directoryPlace("ALL", "US")).toBe("the United States");
    expect(directoryPlace("ALL", "DE")).toBe("Germany");
    expect(directoryPlace("ALL", null)).toBeNull();
  });
});
