import { describe, expect, it } from "vitest";
import {
  CAMPUS_ITEMS,
  DESKTOP_NAV_SECTIONS,
  DRAWER_SECTIONS,
  MORE_HUB_SECTIONS,
  type NavGroup,
  ROUTES,
  withCampusItems,
} from "./navigation";

const menus: [string, NavGroup[]][] = [
  ["sidebar", DESKTOP_NAV_SECTIONS],
  ["drawer", DRAWER_SECTIONS],
  ["More page", MORE_HUB_SECTIONS],
];
const campusHrefs = CAMPUS_ITEMS.map((item) => item.href);
const hrefs = (sections: NavGroup[]) => sections.flatMap((section) => section.items.map((item) => item.href));

describe.each(menus)("campus features in the %s", (_name, sections) => {
  it("are absent while the campus is closed or unknown", () => {
    for (const campusOpen of [false, undefined]) {
      expect(withCampusItems(sections, campusOpen)).toBe(sections);
    }
    for (const href of campusHrefs) expect(hrefs(sections)).not.toContain(href);
  });

  it("appear once, in the Campus group, when it opens", () => {
    const open = withCampusItems(sections, true);
    const campus = open.find((section) => section.group === "Campus");
    expect(campus?.items.map((item) => item.href)).toEqual(expect.arrayContaining(campusHrefs));
    expect(hrefs(open)).toHaveLength(hrefs(sections).length + campusHrefs.length);
  });
});

it("offers the campus board by name", () => {
  expect(CAMPUS_ITEMS.find((item) => item.href === ROUTES.board)?.label).toBe("Campus board");
});
