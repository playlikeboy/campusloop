import { describe, expect, it } from "vitest";
import { stripEmptyParens } from "./display";

describe("stripEmptyParens", () => {
  it("drops empty brackets and keeps real ones", () => {
    expect(stripEmptyParens("Chemistry ()")).toBe("Chemistry");
    expect(stripEmptyParens("Real Analysis () (MA401) — Monsoon 2022")).toBe("Real Analysis (MA401) — Monsoon 2022");
    expect(stripEmptyParens("Maths ( )")).toBe("Maths");
    expect(stripEmptyParens("Physics (PH101)")).toBe("Physics (PH101)");
    expect(stripEmptyParens(null)).toBe("");
  });
});
