import { describe, expect, it } from "vitest";
import { DESKTOP_NAV_ITEMS, DRAWER_SECTIONS, MOBILE_BOTTOM_ITEMS, MORE_HUB_SECTIONS, ROUTES } from "./navigation";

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
    // "Confessions" is the longest label; it fits a 72px column at 360px.
    for (const item of MOBILE_BOTTOM_ITEMS) expect(item.label.length).toBeLessThanOrEqual(11);
  });

  it("is Home, Explore, Confessions, Learn, Chat", () => {
    expect(MOBILE_BOTTOM_ITEMS.map((i) => i.href)).toEqual([
      ROUTES.home,
      ROUTES.explore,
      ROUTES.confessions,
      ROUTES.courses,
      ROUTES.chat,
    ]);
  });

  it("gives /confessions to its own tab, not Home", () => {
    const owners = MOBILE_BOTTOM_ITEMS.filter(
      (i) => i.href === ROUTES.confessions || i.match?.includes(ROUTES.confessions)
    );
    expect(owners.map((i) => i.href)).toEqual([ROUTES.confessions]);
  });

  it("keeps Events reachable outside the bar", () => {
    expect(MOBILE_BOTTOM_ITEMS.some((i) => i.href === ROUTES.events)).toBe(false);
    expect(DRAWER_SECTIONS.some((g) => g.items.some((i) => i.href === ROUTES.events))).toBe(true);
    expect(DESKTOP_NAV_ITEMS.some((i) => i.href === ROUTES.events)).toBe(true);
    expect(MORE_HUB_SECTIONS.some((g) => g.items.some((i) => i.href === ROUTES.events))).toBe(true);
  });
});
