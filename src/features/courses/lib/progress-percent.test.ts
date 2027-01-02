import { describe, expect, test } from "vitest";
import { progressPercent } from "./progress-percent";

describe("progressPercent", () => {
  test("never rounds an unfinished course up to 100", () => {
    expect(progressPercent(199, 200)).toBe(99);
    expect(progressPercent(200, 200)).toBe(100);
  });

  test("caps removed lectures and handles an empty course", () => {
    expect(progressPercent(12, 10)).toBe(100);
    expect(progressPercent(0, 0)).toBe(0);
    expect(progressPercent(1, 3)).toBe(33);
  });
});
