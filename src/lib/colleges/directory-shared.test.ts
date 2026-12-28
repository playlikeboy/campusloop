import { describe, expect, it } from "vitest";
import { collegesHref } from "./directory-shared";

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
});
