import { describe, expect, it } from "vitest";
import { interleaveSeeded, seededPageSplit, seededPeriod } from "./seeded-mix";

const NOW = new Date("2026-12-06T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000);

type P = { id: string; createdAt: Date; isSeeded: boolean };
const real = (n: number, ageHours: number, prefix = "r"): P[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, createdAt: hoursAgo(ageHours), isSeeded: false }));
const seeded = (n: number): P[] => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, createdAt: hoursAgo(1), isSeeded: true }));

function maxSeededInWindow(items: P[], window: number): number {
  let max = 0;
  for (let i = 0; i < items.length; i++) {
    max = Math.max(max, items.slice(i, i + window).filter((p) => p.isSeeded).length);
  }
  return max;
}

describe("seededPeriod / seededPageSplit", () => {
  it("turns a ratio into a spacing", () => {
    expect(seededPeriod(0.2)).toBe(5);
    expect(seededPeriod(0.25)).toBe(4);
    expect(seededPeriod(0)).toBe(Number.POSITIVE_INFINITY);
    expect(seededPeriod(Number.NaN)).toBe(Number.POSITIVE_INFINITY);
  });

  it("splits a page between real and seeded posts", () => {
    expect(seededPageSplit(20, 0.2)).toEqual({ seeded: 4, real: 16 });
    expect(seededPageSplit(20, 0)).toEqual({ seeded: 0, real: 20 });
    expect(seededPageSplit(3, 0.2)).toEqual({ seeded: 0, real: 3 });
  });
});

describe("interleaveSeeded", () => {
  it("puts at most 1 seeded post in any 5 items", () => {
    const out = interleaveSeeded(real(20, 100), seeded(10), { ratio: 0.2, limit: 20, now: NOW });
    expect(out).toHaveLength(20);
    expect(out.filter((p) => p.isSeeded)).toHaveLength(4);
    expect(maxSeededInWindow(out, 5)).toBe(1);
    expect(out[4].isSeeded).toBe(true);
    expect(out[3].isSeeded).toBe(false);
  });

  it("keeps real posts in their ranked order", () => {
    const r = real(16, 100);
    const out = interleaveSeeded(r, seeded(4), { ratio: 0.2, limit: 20, now: NOW });
    expect(out.filter((p) => !p.isSeeded).map((p) => p.id)).toEqual(r.map((p) => p.id));
  });

  it("ranks every real post from the last 48 hours above any seeded post", () => {
    const r = [...real(7, 10, "fresh"), ...real(10, 100, "old")];
    const out = interleaveSeeded(r, seeded(4), { ratio: 0.2, limit: 20, now: NOW });
    const firstSeeded = out.findIndex((p) => p.isSeeded);
    const lastFresh = out.map((p) => p.id.startsWith("fresh")).lastIndexOf(true);
    expect(firstSeeded).toBeGreaterThan(lastFresh);
    expect(maxSeededInWindow(out, 5)).toBe(1);
  });

  it("never pads a page with seeded posts once real posts run out", () => {
    const out = interleaveSeeded(real(3, 100), seeded(10), { ratio: 0.2, limit: 20, now: NOW });
    expect(out.map((p) => p.isSeeded)).toEqual([false, false, false]);
    const out2 = interleaveSeeded(real(6, 100), seeded(10), { ratio: 0.2, limit: 20, now: NOW });
    expect(out2.filter((p) => p.isSeeded)).toHaveLength(1);
    expect(out2).toHaveLength(7);
  });

  it("returns only real posts when the ratio is 0", () => {
    const out = interleaveSeeded(real(5, 100), seeded(5), { ratio: 0, limit: 20, now: NOW });
    expect(out.every((p) => !p.isSeeded)).toBe(true);
  });

  it("respects the limit", () => {
    expect(interleaveSeeded(real(30, 100), seeded(10), { ratio: 0.2, limit: 10, now: NOW })).toHaveLength(10);
  });
});
