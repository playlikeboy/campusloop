import { describe, expect, it } from "vitest";
import { haversineKm, isValidPoint, roundCoord } from "./distance";

describe("geo distance", () => {
  it("haversine matches a known distance (Ranchi to Delhi ~ 1000 km)", () => {
    const km = haversineKm({ latitude: 23.34, longitude: 85.31 }, { latitude: 28.61, longitude: 77.21 });
    expect(km).toBeGreaterThan(950);
    expect(km).toBeLessThan(1050);
  });

  it("rounds to 2 decimals (~1 km grid)", () => {
    expect(roundCoord(23.412345)).toBe(23.41);
    expect(roundCoord(-77.2099)).toBe(-77.21);
  });

  it("rejects invalid and null-island points", () => {
    expect(isValidPoint(0, 0)).toBe(false);
    expect(isValidPoint(91, 10)).toBe(false);
    expect(isValidPoint("23", 85)).toBe(false);
    expect(isValidPoint(23.3, 85.3)).toBe(true);
  });
});
