import { describe, expect, it } from "vitest";
import { sharedContact } from "./contact";

describe("the contact a student left on a listing", () => {
  it("is the number they typed", () => {
    expect(sharedContact(" 98765 43210 ", "ravi")).toBe("98765 43210");
  });

  it("is missing when the server filled in their own username", () => {
    expect(sharedContact("@ravi", "ravi")).toBeNull();
  });

  it("is missing when the field is empty", () => {
    expect(sharedContact(null, "ravi")).toBeNull();
    expect(sharedContact("", "ravi")).toBeNull();
  });
});
