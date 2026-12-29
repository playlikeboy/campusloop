import { describe, expect, it } from "vitest";
import { freeUsername, usernameBase } from "./usernames";
import { validateUsername } from "./validation";

describe("usernameBase", () => {
  it("makes a valid handle from an email name", () => {
    expect(usernameBase("Aarav.Sharma+notes")).toBe("aarav_sharma_notes");
    expect(usernameBase("__riya--k__")).toBe("riya_k");
  });

  it("falls back when too little is left", () => {
    expect(usernameBase("..")).toBe("student");
    expect(usernameBase("a")).toBe("student");
  });

  it("leaves room for a number and always passes validation", () => {
    const base = usernameBase("a.very.long.email.name.that.goes.on.and.on");
    expect(base.length).toBeLessThanOrEqual(24);
    expect(validateUsername(`${base}12345`).isValid).toBe(true);
  });
});

describe("freeUsername", () => {
  it("keeps the base when it is free", () => {
    expect(freeUsername("riya", ["riya_k"])).toBe("riya");
  });

  it("adds the first free number", () => {
    expect(freeUsername("riya", ["riya", "riya2", "riya4"])).toBe("riya3");
    expect(freeUsername("riya", ["RIYA"])).toBe("riya2");
  });

  it("never offers a reserved handle", () => {
    expect(freeUsername("admin", [])).toBe("admin2");
  });
});
