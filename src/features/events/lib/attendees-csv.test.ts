import { describe, expect, it } from "vitest";
import { csvCell } from "./attendees-csv";

describe("csvCell", () => {
  it("quotes text and keeps quotes inside it", () => {
    expect(csvCell('Riya "RJ" Jain')).toBe('"Riya ""RJ"" Jain"');
    expect(csvCell(null)).toBe('""');
    expect(csvCell(3)).toBe('"3"');
  });

  it("never hands a spreadsheet a formula", () => {
    for (const text of ['=HYPERLINK("http://x","Prize")', "@SUM(A1)", "+cmd|x", "-2+cmd|x", "\t=1+1"])
      expect(csvCell(text).startsWith(`"'`)).toBe(true);
  });

  it("leaves phone numbers as they are", () => {
    expect(csvCell("+91 98765 43210")).toBe('"+91 98765 43210"');
  });
});
