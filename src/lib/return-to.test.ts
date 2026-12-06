import { describe, expect, it } from "vitest";
import {
  clearReturnToCookie,
  courseSlugFromReturnTo,
  isCourseReturnTo,
  readReturnToCookie,
  RETURN_TO_COOKIE,
  returnToCookie,
  safeReturnTo,
} from "./return-to";

describe("safeReturnTo", () => {
  it("keeps same-origin paths", () => {
    expect(safeReturnTo("/courses/cs50")).toBe("/courses/cs50");
    expect(safeReturnTo("/learn/cs50/abc?t=30")).toBe("/learn/cs50/abc?t=30");
    expect(safeReturnTo("  /feeds  ")).toBe("/feeds");
  });

  it("rejects empty and non-string input", () => {
    expect(safeReturnTo(null)).toBeNull();
    expect(safeReturnTo(undefined)).toBeNull();
    expect(safeReturnTo("")).toBeNull();
    expect(safeReturnTo("   ")).toBeNull();
  });

  it("rejects anything that is not a path", () => {
    expect(safeReturnTo("https://campusloop.space/feeds")).toBeNull();
    expect(safeReturnTo("https://evil.com")).toBeNull();
    expect(safeReturnTo("javascript:alert(1)")).toBeNull();
    expect(safeReturnTo("courses/cs50")).toBeNull();
  });

  it("rejects protocol-relative and backslash tricks", () => {
    expect(safeReturnTo("//evil.com")).toBeNull();
    expect(safeReturnTo("/\\evil.com")).toBeNull();
    expect(safeReturnTo("/%2F%2Fevil.com")).toBeNull();
    expect(safeReturnTo("/%5Cevil.com")).not.toBe("/\\evil.com");
  });

  it("rejects control characters and whitespace inside", () => {
    expect(safeReturnTo("/feeds\n/evil")).toBeNull();
    expect(safeReturnTo("/fe eds")).toBeNull();
    expect(safeReturnTo("/feeds\u0000")).toBeNull();
  });

  it("rejects auth pages so sign-up never loops", () => {
    expect(safeReturnTo("/sign-up")).toBeNull();
    expect(safeReturnTo("/sign-in?returnTo=/feeds")).toBeNull();
    expect(safeReturnTo("/handler/oauth-callback")).toBeNull();
  });

  it("rejects very long values", () => {
    expect(safeReturnTo(`/${"a".repeat(600)}`)).toBeNull();
  });
});

describe("course paths", () => {
  it("detects course and lecture paths", () => {
    expect(isCourseReturnTo("/courses")).toBe(true);
    expect(isCourseReturnTo("/courses/cs50")).toBe(true);
    expect(isCourseReturnTo("/learn/cs50/l1")).toBe(true);
    expect(isCourseReturnTo("/coursesx")).toBe(false);
    expect(isCourseReturnTo("/feeds")).toBe(false);
    expect(isCourseReturnTo(null)).toBe(false);
  });

  it("pulls the slug out", () => {
    expect(courseSlugFromReturnTo("/courses/cs50")).toBe("cs50");
    expect(courseSlugFromReturnTo("/courses/cs50?tab=reviews")).toBe("cs50");
    expect(courseSlugFromReturnTo("/learn/intro-to-ml/abc")).toBe("intro-to-ml");
    expect(courseSlugFromReturnTo("/courses")).toBeNull();
    expect(courseSlugFromReturnTo("/feeds")).toBeNull();
  });
});

describe("cookie helpers", () => {
  it("builds a short-lived, path-wide cookie", () => {
    const c = returnToCookie("/courses/cs50", true);
    expect(c.startsWith(`${RETURN_TO_COOKIE}=%2Fcourses%2Fcs50;`)).toBe(true);
    expect(c).toContain("Max-Age=1800");
    expect(c).toContain("Path=/");
    expect(c).toContain("SameSite=Lax");
    expect(c).toContain("Secure");
    expect(returnToCookie("/x", false)).not.toContain("Secure");
    expect(clearReturnToCookie()).toContain("Max-Age=0");
  });

  it("reads encoded and plain values, and sanitizes them", () => {
    expect(readReturnToCookie("%2Fcourses%2Fcs50")).toBe("/courses/cs50");
    expect(readReturnToCookie("/courses/cs50")).toBe("/courses/cs50");
    expect(readReturnToCookie("https%3A%2F%2Fevil.com")).toBeNull();
    expect(readReturnToCookie("%E0%A4%A")).toBeNull();
    expect(readReturnToCookie(undefined)).toBeNull();
  });
});
