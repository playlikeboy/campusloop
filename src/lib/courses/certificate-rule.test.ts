import { describe, expect, it } from "vitest";
import { type CertificateInput, checkCertificate, type RuleLecture } from "./certificate-rule";

const NOW = new Date("2026-12-29T12:00:00Z");
const HOUR = 3_600_000;

const video = (id: string, overrides: Partial<RuleLecture> = {}): RuleLecture => ({
  id,
  kind: "VIDEO",
  videoProvider: "youtube",
  videoRef: `yt-${id}`,
  durationSec: 3600,
  ...overrides,
});
const lectures = Array.from({ length: 10 }, (_, i) => video(`l${i}`));
const ids = lectures.map((l) => l.id);
const watchedTo = (count: number, sec: number) => Object.fromEntries(ids.slice(0, count).map((id) => [id, sec]));

const check = (overrides: Partial<CertificateInput> = {}) =>
  checkCertificate({
    lectures,
    completedIds: ids,
    positions: watchedTo(10, 3300),
    enrolledAt: new Date(NOW.getTime() - 20 * HOUR),
    now: NOW,
    ...overrides,
  });

describe("checkCertificate", () => {
  it("is ready when the course was watched", () => {
    expect(check()).toEqual({ ready: true });
  });

  it("needs every lecture done", () => {
    const result = check({ completedIds: ids.slice(0, 9) });
    expect(result).toMatchObject({ ready: false, reason: "lectures" });
    if (!result.ready) expect(result.message).toContain("9 of 10");
  });

  it("refuses a course that was only ticked off", () => {
    const result = check({ positions: {} });
    expect(result).toMatchObject({ ready: false, reason: "watched" });
    if (!result.ready) expect(result.message).toMatch(/0 of 10 lectures.*needs 7/);
  });

  it("allows a few skipped lectures but not many", () => {
    expect(check({ positions: watchedTo(7, 3300) }).ready).toBe(true);
    expect(check({ positions: watchedTo(6, 3300) }).ready).toBe(false);
  });

  it("does not count a lecture stopped before the middle", () => {
    expect(check({ positions: watchedTo(10, 1000) })).toMatchObject({ reason: "watched" });
  });

  it("refuses a ten-hour course finished in one hour", () => {
    const result = check({ enrolledAt: new Date(NOW.getTime() - HOUR) });
    expect(result).toMatchObject({ ready: false, reason: "time" });
  });

  it("passes double speed with skips", () => {
    expect(check({ enrolledAt: new Date(NOW.getTime() - 3.5 * HOUR), positions: watchedTo(7, 3300) }).ready).toBe(true);
  });

  it("only asks for the tick on links and embeds that cannot report a position", () => {
    const mixed = [
      video("a"),
      video("b", { videoProvider: "vimeo" }),
      video("e", { videoProvider: "archiveorg", videoRef: "some-item" }),
      video("c", { kind: "LINK", videoProvider: "link" }),
      video("d", { kind: "ARTICLE", videoProvider: null, durationSec: 0 }),
    ];
    const result = check({ lectures: mixed, completedIds: ["a", "b", "c", "d", "e"], positions: { a: 3000 } });
    expect(result).toEqual({ ready: true });
  });

  it("is never ready for an empty course", () => {
    expect(check({ lectures: [], completedIds: [] }).ready).toBe(false);
  });
});
