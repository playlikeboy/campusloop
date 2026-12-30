import { describe, expect, it } from "vitest";
import { fillDailySeries, istDay, percentChange, postLabel } from "./insights-shape";

const NOW = new Date("2026-12-06T10:00:00Z");

describe("insights shaping", () => {
  it("istDay rolls over at IST midnight, not UTC", () => {
    expect(istDay(new Date("2026-12-05T18:29:00Z"))).toBe("2026-12-05");
    expect(istDay(new Date("2026-12-05T18:31:00Z"))).toBe("2026-12-06");
  });

  it("fills every day, oldest first, with zeros for gaps", () => {
    const series = fillDailySeries([{ day: "2026-12-06", count: 4 }, { day: "2026-12-04", count: 2 }], 3, NOW);
    expect(series).toEqual([
      { day: "2026-12-04", count: 2 },
      { day: "2026-12-05", count: 0 },
      { day: "2026-12-06", count: 4 },
    ]);
  });

  it("drops rows outside the window", () => {
    const series = fillDailySeries([{ day: "2026-10-01", count: 9 }], 30, NOW);
    expect(series).toHaveLength(30);
    expect(series.reduce((s, d) => s + d.count, 0)).toBe(0);
  });

  it("percentChange needs a base", () => {
    expect(percentChange(0, 5)).toBeNull();
    expect(percentChange(10, 15)).toBe(50);
  });

  it("postLabel prefers the title and truncates", () => {
    expect(postLabel({ title: "Hello", body: "x" })).toBe("Hello");
    expect(postLabel({ body: "a  b\nc" })).toBe("a b c");
    expect(postLabel({ body: "x".repeat(200) }, 10)).toHaveLength(10);
    expect(postLabel({})).toBe("Untitled post");
  });
});
