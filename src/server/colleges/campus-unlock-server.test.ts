import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const where = vi.fn();
const redis = { get: vi.fn(), set: vi.fn() };
let hasRedis = true;

vi.mock("@/server/db", () => ({ getDb: () => ({ select: () => ({ from: () => ({ where }) }) }) }));
vi.mock("@/server/platform/redis", () => ({ getRedis: () => (hasRedis ? redis : null) }));

import { clearCampusCacheForTests, getCampusOpen } from "./campus-unlock-server";

const college = { id: "college-1", slug: "college-1", source: "admin" };
const HOUR = 60 * 60 * 1000;
const members = (n: number) => where.mockResolvedValue([{ n }]);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-01-10T10:00:00Z") });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  clearCampusCacheForTests();
  hasRedis = true;
  where.mockReset();
  redis.get.mockReset().mockResolvedValue(null);
  redis.set.mockReset().mockResolvedValue("OK");
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("getCampusOpen", () => {
  it("opens at ten active members and remembers it", async () => {
    members(10);
    await expect(getCampusOpen(college)).resolves.toBe(true);
    expect(redis.set).toHaveBeenCalledWith(
      "campus:unlock:college-1",
      { open: true, countedAt: Date.now() },
      expect.objectContaining({ ex: expect.any(Number) })
    );
  });

  it("stays closed below ten", async () => {
    members(9);
    await expect(getCampusOpen(college)).resolves.toBe(false);
  });

  it("counts real, active members of that college seen in the last seven days", async () => {
    members(0);
    await getCampusOpen(college);
    const { sql, params } = new PgDialect().sqlToQuery(where.mock.calls[0][0]);
    for (const column of ["institution_id", "is_seeded", "is_ai", "status", "last_seen_at"]) {
      expect(sql).toContain(`"${column}"`);
    }
    expect(params).toEqual(["college-1", false, false, "ACTIVE", "2026-01-03T10:00:00.000Z"]);
  });

  it("counts once an hour", async () => {
    members(12);
    await getCampusOpen(college);
    vi.advanceTimersByTime(HOUR - 1);
    await getCampusOpen(college);
    expect(where).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2);
    await getCampusOpen(college);
    expect(where).toHaveBeenCalledTimes(2);
  });

  it("uses the count another isolate stored in the last hour", async () => {
    redis.get.mockResolvedValue({ open: true, countedAt: Date.now() - HOUR / 2 });
    await expect(getCampusOpen(college)).resolves.toBe(true);
    expect(where).not.toHaveBeenCalled();
  });

  it.each([
    [7, true],
    [6, false],
  ])("with %i active members an open campus is open: %s", async (count, open) => {
    redis.get.mockResolvedValue({ open: true, countedAt: Date.now() - 2 * HOUR });
    members(count);
    await expect(getCampusOpen(college)).resolves.toBe(open);
  });

  it("works without Redis", async () => {
    hasRedis = false;
    members(10);
    await expect(getCampusOpen(college)).resolves.toBe(true);
  });

  it.each([
    ["no college", null],
    ["the preview hub", { id: "hub", slug: "viewer-hub", source: "system" }],
  ])("is closed for %s, without a query", async (_name, institution) => {
    members(500);
    await expect(getCampusOpen(institution)).resolves.toBe(false);
    expect(where).not.toHaveBeenCalled();
  });

  it("is closed when the count fails, and does not retry on every page", async () => {
    where.mockRejectedValue(new Error("database down"));
    await expect(getCampusOpen(college)).resolves.toBe(false);
    await expect(getCampusOpen(college)).resolves.toBe(false);
    expect(where).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(5 * 60 * 1000 + 1);
    members(10);
    await expect(getCampusOpen(college)).resolves.toBe(true);
  });

  it("holds a page 200 ms at most, then uses the late answer on the next one", async () => {
    let answer!: (rows: { n: number }[]) => void;
    where.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const first = getCampusOpen(college);
    await vi.advanceTimersByTimeAsync(200);
    await expect(first).resolves.toBe(false);

    answer([{ n: 10 }]);
    await vi.advanceTimersByTimeAsync(0);
    await expect(getCampusOpen(college)).resolves.toBe(true);
    expect(where).toHaveBeenCalledTimes(1);
  });
});
