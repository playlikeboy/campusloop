import { describe, expect, it } from "vitest";
import { CAMPUS_CLOSE_BELOW, CAMPUS_OPEN_AT, isCampusOpen } from "./campus-unlock";

describe("isCampusOpen", () => {
  it("opens a closed campus at ten active members", () => {
    expect(isCampusOpen(0, false)).toBe(false);
    expect(isCampusOpen(CAMPUS_OPEN_AT - 1, false)).toBe(false);
    expect(isCampusOpen(CAMPUS_OPEN_AT, false)).toBe(true);
  });

  it("keeps an open campus open until it drops below seven", () => {
    expect(isCampusOpen(CAMPUS_OPEN_AT - 1, true)).toBe(true);
    expect(isCampusOpen(CAMPUS_CLOSE_BELOW, true)).toBe(true);
    expect(isCampusOpen(CAMPUS_CLOSE_BELOW - 1, true)).toBe(false);
  });

  it("needs ten again after closing", () => {
    expect(
      [10, 8, 6, 8, 9, 10].reduce<boolean[]>(
        (states, n) => [...states, isCampusOpen(n, states.at(-1) ?? false)],
        []
      )
    ).toEqual([true, true, false, false, false, true]);
  });
});
