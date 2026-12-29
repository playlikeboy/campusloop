import { describe, expect, it } from "vitest";
import { nextToContinue } from "./continue";

const row = (id: string, completedLectures: number, lecturesCount: number, completedAt: string | null = null) => ({
  id,
  course: { lecturesCount },
  completedAt,
  completedLectures,
});

describe("nextToContinue", () => {
  it("picks the latest course with lectures left", () => {
    expect(nextToContinue([row("done", 5, 5, "2026-12-01"), row("half", 2, 9), row("older", 1, 9)])?.id).toBe("half");
  });

  it("skips a course whose lectures are all ticked and one without lectures", () => {
    expect(nextToContinue([row("ticked", 4, 4), row("empty", 0, 0)])).toBeNull();
  });

  it("offers a course that was joined but not started", () => {
    expect(nextToContinue([row("new", 0, 12)])?.id).toBe("new");
  });
});
