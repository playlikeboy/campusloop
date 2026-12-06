import { describe, expect, it } from "vitest";

import { countryBadgeLabel, countryFlag, countryName, isForeignCountry, normalizeCountryCode } from "./country";

describe("countryFlag", () => {
  it("builds the flag from regional indicator symbols", () => {
    expect(countryFlag("US")).toBe("🇺🇸");
    expect(countryFlag("gb")).toBe("🇬🇧");
    expect(countryFlag(" in ")).toBe("🇮🇳");
  });

  it("returns an empty string for invalid codes", () => {
    expect(countryFlag("")).toBe("");
    expect(countryFlag(null)).toBe("");
    expect(countryFlag("USA")).toBe("");
    expect(countryFlag("1A")).toBe("");
  });
});

describe("country names and badges", () => {
  it("names countries in English", () => {
    expect(countryName("US")).toBe("United States");
    expect(countryName("XX", "Somewhere")).toBe("Somewhere");
    expect(countryName(null, "India")).toBe("India");
  });

  it("only badges colleges outside India", () => {
    expect(isForeignCountry("IN")).toBe(false);
    expect(isForeignCountry("us")).toBe(true);
    expect(isForeignCountry(null)).toBe(false);
    expect(countryBadgeLabel("IN")).toBe("");
    expect(countryBadgeLabel("US")).toBe("🇺🇸 United States");
  });

  it("normalizes codes", () => {
    expect(normalizeCountryCode("de")).toBe("DE");
    expect(normalizeCountryCode("Germany")).toBeNull();
  });
});

describe("collegePlace", () => {
  it("joins district and state, falling back to the country", async () => {
    const { collegePlace } = await import("./country");
    expect(collegePlace({ district: "Pune", state: "Maharashtra", countryCode: "IN" })).toBe("Pune, Maharashtra");
    expect(collegePlace({ countryCode: "IN" })).toBe("India");
    expect(collegePlace({ countryCode: "US", country: "United States" })).toBe("United States");
    expect(collegePlace({ countryCode: "US" }, { badged: true })).toBe("");
    expect(collegePlace({ state: "Massachusetts", countryCode: "US" }, { badged: true })).toBe("Massachusetts");
  });
});

import { inPlace } from "./country";
describe("inPlace", () => {
  it("adds 'the' only for country names that take it", () => {
    expect(inPlace("United States")).toBe("the United States");
    expect(inPlace("Cambridge, Massachusetts, United States")).toBe("Cambridge, Massachusetts, United States");
    expect(inPlace("Germany")).toBe("Germany");
  });
});
