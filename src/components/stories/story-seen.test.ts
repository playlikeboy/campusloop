import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { areAllSeen, isStorySeen, markStorySeen } from "./story-seen";

let stored: Map<string, string>;

function stubStorage(overrides: Partial<Storage> = {}) {
  stored = new Map();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      ...overrides,
    },
  });
}

beforeEach(() => stubStorage());
afterEach(() => vi.unstubAllGlobals());

const blocked = () => {
  throw new DOMException("Storage is blocked", "SecurityError");
};

describe("seen stories", () => {
  it("remembers a story under the key the ring has always used", () => {
    expect(isStorySeen("s1")).toBe(false);
    markStorySeen("s1");
    expect(isStorySeen("s1")).toBe(true);
    expect([...stored]).toEqual([["cl_seen_story_s1", "1"]]);
  });

  it("dims only after every story of that person was shown", () => {
    const group = [{ id: "s1" }, { id: "s2" }];
    markStorySeen("s1");
    expect(areAllSeen(group)).toBe(false);
    markStorySeen("s2");
    expect(areAllSeen(group)).toBe(true);
  });

  it("treats every story as new when storage is blocked", () => {
    stubStorage({ getItem: blocked, setItem: blocked });
    expect(() => markStorySeen("s1")).not.toThrow();
    expect(isStorySeen("s1")).toBe(false);
  });

  it("has nothing to say on the server", () => {
    vi.unstubAllGlobals();
    expect(() => markStorySeen("s1")).not.toThrow();
    expect(isStorySeen("s1")).toBe(false);
  });
});
