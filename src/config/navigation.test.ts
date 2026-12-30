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
    for (const item of MOBILE_BOTTOM_ITEMS) expect(item.label.length).toBeLessThanOrEqual(11);
  });

  it("puts the social tabs first: Feed, Chat, Courses, Notes", () => {
    expect(MOBILE_BOTTOM_ITEMS.map((i) => i.href)).toEqual([ROUTES.home, ROUTES.chat, ROUTES.courses, ROUTES.academics]);
  });

  it("lights up exactly one tab for the social pages that have none", () => {
    for (const href of [ROUTES.explore, ROUTES.confessions, ROUTES.communities, ROUTES.events, ROUTES.play]) {
      const owners = MOBILE_BOTTOM_ITEMS.filter((i) => i.href === href || i.match?.includes(href));
      expect(owners.map((i) => i.href), href).toEqual([ROUTES.home]);
    }
  });
});

describe("menus", () => {
  const drawer = new Set(DRAWER_SECTIONS.flatMap((g) => g.items.map((i) => i.href)));

  it("reaches every bottom tab from the drawer, the sidebar and the More page", () => {
    const sidebar = new Set(DESKTOP_NAV_ITEMS.map((i) => i.href));
    const more = new Set(MORE_HUB_SECTIONS.flatMap((g) => g.items.map((i) => i.href)));
    for (const { href } of MOBILE_BOTTOM_ITEMS) {
      expect(drawer.has(href), href).toBe(true);
      expect(sidebar.has(href), href).toBe(true);
      expect(more.has(href), href).toBe(true);
    }
  });

  it("lists every place once", () => {
    expect(drawer.size).toBe(DRAWER_SECTIONS.flatMap((g) => g.items).length);
  });

  it("leaves out the places almost nobody used", () => {
    for (const href of [ROUTES.stories, ROUTES.crush, ROUTES.birthdays, ROUTES.board]) {
      expect(drawer.has(href), href).toBe(false);
    }
  });
});
