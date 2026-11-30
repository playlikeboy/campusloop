import { describe, expect, it } from "vitest";
import { MOBILE_BOTTOM_ITEMS, ROUTES } from "./navigation";

describe("MOBILE_BOTTOM_ITEMS", () => {
  it("has at most five tabs", () => {
    expect(MOBILE_BOTTOM_ITEMS.length).toBeLessThanOrEqual(5);
  });

  it("points every tab at a canonical route", () => {
    const routes = new Set<string>(Object.values(ROUTES));
    for (const item of MOBILE_BOTTOM_ITEMS) expect(routes.has(item.href)).toBe(true);
  });

  it("gives every tab a unique href and a short label", () => {
    const hrefs = MOBILE_BOTTOM_ITEMS.map((i) => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    for (const item of MOBILE_BOTTOM_ITEMS) expect(item.label.length).toBeLessThanOrEqual(7);
  });
});
