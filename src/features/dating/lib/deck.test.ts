import { describe, expect, test } from "vitest";
import { unseenCandidates, withId, withoutId } from "./deck";

const people = (...ids: string[]) => ids.map((id) => ({ id }));

describe("match deck", () => {
  test("shows everyone new after a refresh that already left out swiped people", () => {
    const swiped = withId(withId(new Set<string>(), "a"), "b");
    expect(unseenCandidates(people("a", "b", "c"), swiped)).toEqual(people("c"));
    expect(unseenCandidates(people("c", "d", "e"), swiped)).toEqual(people("c", "d", "e"));
  });

  test("a failed swipe brings back that person and nobody else", () => {
    const swiped = withId(withId(new Set<string>(), "a"), "b");
    expect(unseenCandidates(people("a", "b", "c"), withoutId(swiped, "a"))).toEqual(people("a", "c"));
  });
});
