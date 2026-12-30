import { describe, expect, it } from "vitest";
import { localWords, wordLabel } from "./local-words";

describe("localWords", () => {
  it.each(["IN", "PK", "BD", "NP", "LK"])("keeps hostel, mess and branch in %s", (code) => {
    expect(localWords(code)).toEqual({ hostel: "hostel", mess: "mess", branch: "branch" });
  });

  it.each(["US", "CA"])("says dorm, dining hall and major in %s", (code) => {
    expect(localWords(code)).toEqual({ hostel: "dorm", mess: "dining hall", branch: "major" });
  });

  it.each(["GB", "IE", "AU", "NZ"])("says halls, dining hall and course in %s", (code) => {
    expect(localWords(code)).toEqual({ hostel: "halls", mess: "dining hall", branch: "course" });
  });

  it.each(["NG", "FR", "DE", "JP", "BR"])("says dorm, canteen and major in %s", (code) => {
    expect(localWords(code)).toEqual({ hostel: "dorm", mess: "canteen", branch: "major" });
  });

  it("uses India's words when there is no usable country", () => {
    for (const code of [undefined, null, "", "India", "1"]) expect(localWords(code).hostel).toBe("hostel");
  });

  it("reads codes in any case", () => {
    expect(localWords(" gb ").hostel).toBe("halls");
  });
});

describe("wordLabel", () => {
  it("capitalises only the first word", () => {
    expect(wordLabel("dining hall")).toBe("Dining hall");
  });
});
