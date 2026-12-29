import { describe, expect, it } from "vitest";
import {
  clampTime,
  clearResume,
  cycleSpeed,
  formatSpeed,
  formatTime,
  fractionAt,
  type KeyValueStore,
  pickStart,
  resumePoint,
  RESUME_MAX_ENTRIES,
  RESUME_STORAGE_KEY,
  readResume,
  snapSpeed,
  spokenTime,
  stepSpeed,
  tapZone,
  writeResume,
} from "./logic";

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

describe("formatTime", () => {
  it("formats minutes and seconds", () => {
    expect(formatTime(0)).toBe("0:00");
    expect(formatTime(5)).toBe("0:05");
    expect(formatTime(65.9)).toBe("1:05");
    expect(formatTime(600)).toBe("10:00");
  });
  it("adds hours past an hour", () => {
    expect(formatTime(3600)).toBe("1:00:00");
    expect(formatTime(3723)).toBe("1:02:03");
  });
  it("treats bad input as zero", () => {
    expect(formatTime(Number.NaN)).toBe("0:00");
    expect(formatTime(-4)).toBe("0:00");
    expect(formatTime(Number.POSITIVE_INFINITY)).toBe("0:00");
  });
});

describe("spokenTime", () => {
  it("reads naturally", () => {
    expect(spokenTime(0)).toBe("0 seconds");
    expect(spokenTime(61)).toBe("1 minute 1 second");
    expect(spokenTime(7200)).toBe("2 hours");
  });
});

describe("speeds", () => {
  it("formats", () => {
    expect(formatSpeed(1)).toBe("1x");
    expect(formatSpeed(1.25)).toBe("1.25x");
    expect(formatSpeed(0.5)).toBe("0.5x");
  });
  it("snaps to the nearest offered speed", () => {
    expect(snapSpeed(1.3)).toBe(1.25);
    expect(snapSpeed(9)).toBe(2);
    expect(snapSpeed(Number.NaN)).toBe(1);
  });
  it("steps without wrapping", () => {
    expect(stepSpeed(1, 1)).toBe(1.25);
    expect(stepSpeed(1, -1)).toBe(0.75);
    expect(stepSpeed(2, 1)).toBe(2);
    expect(stepSpeed(0.5, -1)).toBe(0.5);
  });
  it("cycles and wraps", () => {
    expect(cycleSpeed(1)).toBe(1.25);
    expect(cycleSpeed(2)).toBe(0.5);
    let r = 0.5;
    for (let i = 0; i < 7; i++) r = cycleSpeed(r);
    expect(r).toBe(0.5);
  });
});

describe("geometry", () => {
  it("clamps seeks", () => {
    expect(clampTime(-3, 100)).toBe(0);
    expect(clampTime(150, 100)).toBe(100);
    expect(clampTime(50, 0)).toBe(50);
    expect(clampTime(Number.NaN, 100)).toBe(0);
  });
  it("finds tap zones", () => {
    expect(tapZone(10, 300)).toBe("back");
    expect(tapZone(150, 300)).toBe("middle");
    expect(tapZone(290, 300)).toBe("forward");
    expect(tapZone(10, 0)).toBe("middle");
  });
  it("maps pointer to fraction", () => {
    expect(fractionAt(50, 0, 200)).toBe(0.25);
    expect(fractionAt(-10, 0, 200)).toBe(0);
    expect(fractionAt(500, 0, 200)).toBe(1);
  });
});

describe("resume storage", () => {
  it("round-trips a position", () => {
    const s = memoryStore();
    writeResume(s, "a", 125.7, 600);
    expect(readResume(s, "a")).toBe(125);
    expect(readResume(s, "missing")).toBe(0);
  });
  it("skips the first seconds and clears near the end", () => {
    const s = memoryStore();
    writeResume(s, "a", 3, 600);
    expect(s.data.size).toBe(0);
    writeResume(s, "a", 300, 600);
    expect(readResume(s, "a")).toBe(300);
    writeResume(s, "a", 590, 600);
    expect(readResume(s, "a")).toBe(0);
    expect(JSON.parse(s.data.get(RESUME_STORAGE_KEY) ?? "{}")).toEqual({});
  });
  it("keeps positions when the duration is unknown", () => {
    const s = memoryStore();
    writeResume(s, "live", 90, 0);
    expect(readResume(s, "live")).toBe(90);
  });
  it("drops the oldest entries past the cap", () => {
    const s = memoryStore();
    for (let i = 0; i < RESUME_MAX_ENTRIES + 5; i++) writeResume(s, `v${i}`, 60, 600, i);
    const map = JSON.parse(s.data.get(RESUME_STORAGE_KEY) ?? "{}");
    expect(Object.keys(map)).toHaveLength(RESUME_MAX_ENTRIES);
    expect(readResume(s, "v0")).toBe(0);
    expect(readResume(s, `v${RESUME_MAX_ENTRIES + 4}`)).toBe(60);
  });
  it("survives corrupt or throwing storage", () => {
    const s = memoryStore();
    s.data.set(RESUME_STORAGE_KEY, "{not json");
    expect(readResume(s, "a")).toBe(0);
    writeResume(s, "a", 60, 600);
    expect(readResume(s, "a")).toBe(60);
    const broken: KeyValueStore = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(() => writeResume(broken, "a", 60, 600)).not.toThrow();
    expect(readResume(broken, "a")).toBe(0);
    expect(readResume(null, "a")).toBe(0);
  });
  it("clears one entry", () => {
    const s = memoryStore();
    writeResume(s, "a", 60, 600);
    writeResume(s, "b", 60, 600);
    clearResume(s, "a");
    expect(readResume(s, "a")).toBe(0);
    expect(readResume(s, "b")).toBe(60);
  });
});

describe("resumePoint", () => {
  it("resumes a half-watched video and restarts a finished one", () => {
    expect(resumePoint(300, 1000)).toBe(300);
    expect(resumePoint(950, 1000)).toBe(0);
    expect(resumePoint(undefined, 1000)).toBe(0);
    expect(resumePoint(300, 0)).toBe(300);
  });
});

describe("pickStart", () => {
  it("prefers explicit, then local, then fallback", () => {
    expect(pickStart(42, 100, 200)).toBe(42);
    expect(pickStart(0, 100, 200)).toBe(100);
    expect(pickStart(undefined, 0, 200)).toBe(200);
    expect(pickStart(undefined, 0, undefined)).toBe(0);
  });
});
