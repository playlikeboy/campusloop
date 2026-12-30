import { describe, expect, it } from "vitest";
import { attendance, attendancePercent, readAttendanceForm } from "./attendance";

describe("attendance", () => {
  it("counts the classes in a row that reach the target", () => {
    // 28 of 40 is 70%. 36 of 48 is 75%.
    expect(attendance({ held: 40, attended: 28, target: 75 })).toEqual({ kind: "attend", percent: 70, classes: 8, percentAfter: 75 });
  });

  it("counts the classes that can be missed", () => {
    // 34 of 45 is 75.5%, 34 of 46 is 73.9%.
    expect(attendance({ held: 40, attended: 34, target: 75 })).toEqual({ kind: "skip", percent: 85, classes: 5, percentAfter: 75.5 });
  });

  it("allows no miss exactly at the target", () => {
    expect(attendance({ held: 4, attended: 3, target: 75 })).toMatchObject({ kind: "skip", classes: 0 });
  });

  it("handles nobody there, always there and a target of 100", () => {
    expect(attendance({ held: 10, attended: 0, target: 75 })).toMatchObject({ kind: "attend", classes: 30 });
    expect(attendance({ held: 10, attended: 10, target: 75 })).toMatchObject({ kind: "skip", classes: 3 });
    expect(attendance({ held: 10, attended: 9, target: 100 })).toEqual({ kind: "impossible", percent: 90 });
    expect(attendance({ held: 10, attended: 10, target: 100 })).toMatchObject({ kind: "skip", classes: 0 });
  });

  it("is exactly right for every small case: enough, and not one too many", () => {
    const reaches = (attended: number, held: number, target: number) => 100 * attended >= target * held;
    for (let target = 1; target <= 100; target++) {
      for (let held = 1; held <= 40; held++) {
        for (let attended = 0; attended <= held; attended++) {
          const result = attendance({ held, attended, target });
          if (result.kind === "impossible") {
            expect(target === 100 && attended < held).toBe(true);
            continue;
          }
          const n = result.classes;
          const good = result.kind === "skip"
            ? reaches(attended, held + n, target) && !reaches(attended, held + n + 1, target)
            : reaches(attended + n, held + n, target) && !reaches(attended + n - 1, held + n - 1, target);
          if (!good) throw new Error(`wrong for ${attended} of ${held} at ${target}%: ${JSON.stringify(result)}`);
        }
      }
    }
  });

  it("never rounds up to the target", () => {
    expect(attendancePercent(2999, 4000)).toBe(74.9);
  });
});

describe("readAttendanceForm", () => {
  const form = (held: string, attended: string, target = "75") => readAttendanceForm({ held, attended, target });

  it("reads numbers", () => {
    expect(form(" 40", "28 ")).toEqual({ ok: true, numbers: { held: 40, attended: 28, target: 75 } });
  });

  it("does not call an empty field a mistake", () => {
    expect(form("", "")).toEqual({ ok: false, errors: {} });
    expect(form("40", "")).toEqual({ ok: false, errors: {} });
  });

  it.each([
    ["more attended than held", form("10", "11"), "attended"],
    ["no classes held", form("0", "0"), "held"],
    ["a decimal", form("10", "7.5"), "attended"],
    ["a negative number", form("-3", "1"), "held"],
    ["a target over 100", form("10", "7", "101"), "target"],
    ["a target of 0", form("10", "7", "0"), "target"],
  ])("explains %s at its field", (_name, result, field) => {
    expect(result.ok).toBe(false);
    expect(Object.keys((result as { errors: object }).errors)).toEqual([field]);
  });
});
