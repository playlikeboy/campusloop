import { describe, expect, it } from "vitest";
import { EMPTY_VERSUS, type VersusCollege, versusLabels } from "./college-versus";

const MESRA: VersusCollege = { id: "1", name: "Birla Institute of Technology, Mesra", countryCode: "IN" };
const DELHI: VersusCollege = { id: "2", name: "Indian Institute of Technology, Delhi", countryCode: "IN" };

describe("versusLabels", () => {
  it("uses the short college names", () => {
    expect(versusLabels([MESRA, DELHI])).toEqual(["BIT Mesra", "IIT Delhi"]);
  });

  it("needs two different colleges", () => {
    expect(versusLabels(EMPTY_VERSUS)).toBeNull();
    expect(versusLabels([MESRA, null])).toBeNull();
    expect(versusLabels([MESRA, MESRA])).toBeNull();
  });

  it("keeps the campus of a university system abroad", () => {
    const berkeley = { id: "3", name: "University of California, Berkeley", countryCode: "US" };
    const ucl = { id: "4", name: "University College London, University of London", countryCode: "GB" };
    expect(versusLabels([berkeley, ucl])).toEqual(["University of California, Berkeley", "University College London"]);
  });

  it("tells apart two colleges with the same short name", () => {
    const pune = { id: "5", name: "Government College, Pune", countryCode: "IN" };
    const nashik = { id: "6", name: "Government College, Nashik", countryCode: "IN" };
    expect(versusLabels([pune, nashik])).toEqual(["Government College, Pune", "Government College, Nashik"]);

    const a = { id: "7", name: "City College", place: "Kolkata, West Bengal" };
    const b = { id: "8", name: "City College", place: "Manchester" };
    expect(versusLabels([a, b])).toEqual(["City College, Kolkata, West Bengal", "City College, Manchester"]);
    expect(versusLabels([{ ...a, place: null }, { ...b, place: null }])).toBeNull();
  });

  it("fits the 80 characters an option may have", () => {
    const long = { id: "9", name: `Institute of ${"Very ".repeat(30)}Long Names` };
    const labels = versusLabels([long, MESRA]);
    expect(labels?.[0].length).toBeLessThanOrEqual(80);
  });
});
