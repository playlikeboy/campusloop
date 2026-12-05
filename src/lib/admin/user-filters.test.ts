import { describe, expect, it } from "vitest";
import { activeFilterCount, csvCell, DEFAULT_FILTERS, filtersToSearch, parseUserFilters, toCsv } from "./user-filters";

describe("parseUserFilters", () => {
  it("returns defaults for an empty query", () => {
    expect(parseUserFilters({})).toEqual(DEFAULT_FILTERS);
  });
  it("reads every filter", () => {
    const f = parseUserFilters({
      q: "@riya",
      college: "inst_35df75700bb23dd30311ef5f",
      verified: "no",
      onboarding: "pending",
      status: "banned",
      source: "invited",
      active: "7",
      dormant: "30",
      sort: "points",
      dir: "asc",
      page: "3",
      size: "50",
    });
    expect(f).toMatchObject({
      q: "riya",
      college: "inst_35df75700bb23dd30311ef5f",
      verified: "no",
      onboarding: "pending",
      status: "banned",
      source: "invited",
      activeWithin: 7,
      dormant: 30,
      sort: "points",
      dir: "asc",
      page: 3,
      pageSize: 50,
    });
  });
  it("rejects hostile or unknown values", () => {
    const f = parseUserFilters({
      q: "%_' or 1=1 --",
      college: "x'; drop table users;--",
      verified: "maybe",
      status: "ADMIN",
      active: "9999",
      sort: "password",
      page: "-4",
      size: "100000",
    });
    expect(f.q).not.toMatch(/[%_]/);
    expect(f.college).toBeNull();
    expect(f.verified).toBe("all");
    expect(f.status).toBe("all");
    expect(f.activeWithin).toBe(0);
    expect(f.sort).toBe("recent");
    expect(f.page).toBe(1);
    expect(f.pageSize).toBe(100);
  });
  it("takes the first value of repeated params and caps the search length", () => {
    expect(parseUserFilters({ verified: ["yes", "no"] }).verified).toBe("yes");
    expect(parseUserFilters({ q: "a".repeat(200) }).q.length).toBe(80);
  });
  it("defaults the direction by sort", () => {
    expect(parseUserFilters({ sort: "name" }).dir).toBe("asc");
    expect(parseUserFilters({ sort: "active" }).dir).toBe("desc");
  });
});

describe("filtersToSearch", () => {
  it("drops defaults and round-trips", () => {
    expect(filtersToSearch(DEFAULT_FILTERS)).toBe("");
    const f = parseUserFilters({ q: "riya", verified: "yes", active: "1", page: "2" });
    const back = parseUserFilters(Object.fromEntries(new URLSearchParams(filtersToSearch(f).slice(1))));
    expect(back).toEqual(f);
  });
  it("counts active filters", () => {
    expect(activeFilterCount(DEFAULT_FILTERS)).toBe(0);
    expect(activeFilterCount(parseUserFilters({ q: "a b", status: "banned", dormant: "7" }))).toBe(3);
  });
});

describe("csv", () => {
  it("quotes and defuses formulas", () => {
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell(null)).toBe("");
    expect(csvCell(new Date("2026-01-02T00:00:00Z"))).toBe("2026-01-02T00:00:00.000Z");
  });
  it("builds a file", () => {
    expect(toCsv(["a", "b"], [[1, "x,y"]])).toBe('a,b\n1,"x,y"');
  });
});
