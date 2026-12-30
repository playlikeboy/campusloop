import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ value: null as string | null, reads: 0, fail: false, written: [] as string[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  // Pass-through: the isolate cache in server.ts is what these tests look at.
  unstable_cache: (fn: () => unknown) => fn,
  revalidateTag: () => undefined,
  revalidatePath: () => undefined,
}));
vi.mock("@/server/db", () => ({
  getDb: () => ({
    query: {
      platformSettings: {
        findFirst: async () => {
          state.reads += 1;
          if (state.fail) throw new Error("db down");
          return state.value === null ? undefined : { key: "active_season", value: state.value };
        },
      },
    },
    insert: () => ({
      values: (row: { value: string }) => ({
        onConflictDoUpdate: async () => {
          state.written.push(row.value);
          state.value = row.value;
        },
      }),
    }),
  }),
}));

import { clearSeasonSettingCache, getSeasonSetting, getServerSeason, saveSeasonSetting } from "./server";

const ist = (date: string) => new Date(`${date}T12:00:00+05:30`);

describe("active season setting", () => {
  beforeEach(() => {
    state.value = null;
    state.reads = 0;
    state.fail = false;
    state.written = [];
    clearSeasonSettingCache();
  });

  it("is auto when the row is missing, and reads the database once per minute", async () => {
    expect(await getSeasonSetting()).toBe("auto");
    expect(await getSeasonSetting()).toBe("auto");
    expect(state.reads).toBe(1);
  });

  it("reads off, a season id, and treats junk as auto", async () => {
    state.value = "off";
    expect(await getSeasonSetting()).toBe("off");
    clearSeasonSettingCache();
    state.value = "neon-nights";
    expect(await getSeasonSetting()).toBe("neon-nights");
    clearSeasonSettingCache();
    state.value = "not-a-season";
    expect(await getSeasonSetting()).toBe("auto");
  });

  it("falls back to auto, then to the last known value, when the database fails", async () => {
    state.fail = true;
    expect(await getSeasonSetting()).toBe("auto");
    state.fail = false;
    state.value = "off";
    expect(await getSeasonSetting({ fresh: true })).toBe("off");
    state.fail = true;
    expect(await getSeasonSetting({ fresh: true })).toBe("off");
  });

  it("saves a normalised value and serves it at once", async () => {
    expect(await saveSeasonSetting("winter-lights")).toBe("winter-lights");
    expect(await saveSeasonSetting("nonsense")).toBe("auto");
    expect(await saveSeasonSetting(42)).toBe("auto");
    expect(state.written).toEqual(["winter-lights", "auto", "auto"]);
    const reads = state.reads;
    expect(await getSeasonSetting()).toBe("auto");
    expect(state.reads).toBe(reads);
  });

  it("picks the season for the request: by date, forced, or off", async () => {
    expect((await getServerSeason(ist("2026-12-10"))).season?.id).toBe("winter-lights");
    expect((await getServerSeason(ist("2026-11-30"))).season).toBeNull();
    await saveSeasonSetting("neon-nights");
    expect((await getServerSeason(ist("2026-12-10"))).season?.id).toBe("neon-nights");
    await saveSeasonSetting("off");
    const off = await getServerSeason(ist("2026-12-10"));
    expect(off.season).toBeNull();
    expect(off.now).toBe(ist("2026-12-10").getTime());
  });
});
