import { afterEach, describe, expect, it, vi } from "vitest";
import {
  closeStudyQuestion,
  DISMISS_DAYS,
  holdStudyPrompt,
  openStudyQuestion,
  shouldAskStudyDay,
  studyDayLabel,
  studyQuestion,
} from "./study-prompt";

const DAY = 86_400_000;

function storage(): Storage {
  const items = new Map<string, string>();
  return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v) } as unknown as Storage;
}

afterEach(() => vi.unstubAllGlobals());

describe("asking for the next study day", () => {
  it("asks once, then waits until the reminder or a few days after a dismissal", () => {
    vi.stubGlobal("localStorage", storage());
    const now = Date.now();
    expect(shouldAskStudyDay(now)).toBe(true);
    holdStudyPrompt(now + DAY);
    expect(shouldAskStudyDay(now)).toBe(false);
    expect(shouldAskStudyDay(now + DAY)).toBe(true);
    holdStudyPrompt();
    expect(shouldAskStudyDay(now + (DISMISS_DAYS - 1) * DAY)).toBe(false);
  });

  it("stays quiet when storage is blocked", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(shouldAskStudyDay()).toBe(false);
    expect(() => holdStudyPrompt()).not.toThrow();
  });

  it("names the days", () => {
    const wednesday = new Date("2026-12-09T12:00:00Z");
    expect(([1, 2, 7] as const).map((d) => studyDayLabel(d, wednesday))).toEqual(["Tomorrow", "Friday", "In a week"]);
    // 1 am on Wednesday in India: two days on is Thursday evening, the time that gets booked.
    expect(studyDayLabel(2, new Date("2026-12-09T01:00:00+05:30"))).toBe("Thursday");
  });

  it("keeps the question open for the next lecture of the same course", () => {
    openStudyQuestion("dbms", 3);
    expect(studyQuestion("dbms")).toBe(3);
    expect(studyQuestion("cs50")).toBeNull();
    closeStudyQuestion();
    expect(studyQuestion("dbms")).toBeNull();
  });
});
