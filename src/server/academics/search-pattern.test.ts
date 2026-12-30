import { describe, expect, it } from "vitest";
import { containsPattern, escapeLike } from "./search-pattern";

describe("escapeLike", () => {
  it("escapes %, _ and the backslash itself", () => {
    expect(escapeLike("100%")).toBe("100\\%");
    expect(escapeLike("CS_101")).toBe("CS\\_101");
    expect(escapeLike("a\\b")).toBe("a\\\\b");
    expect(escapeLike("plain text")).toBe("plain text");
  });
  it("makes a lone wildcard search match only itself", () => {
    expect(containsPattern("%")).toBe("%\\%%");
    expect(containsPattern("_")).toBe("%\\_%");
  });
});
