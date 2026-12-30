import "server-only";

import { eq } from "drizzle-orm";
import { SEASON_SETTING_KEY, type SeasonDefinition } from "@/config/seasons";
import { getDb } from "@/server/db";
import { platformSettings } from "@/server/db/schema";
import { getActiveSeason, parseSeasonSetting, type SeasonSetting } from "@/lib/seasons";

/**
 * The admin "active season" setting, stored in `platform_settings` like the
 * other admin toggles (see src/server/auth/trust-server.ts). A missing row means "auto".
 *
 * Cached per isolate for 60s (same as member access). Only dynamic routes may call
 * this. The root layout must NOT: reading it there (with unstable_cache) made every
 * static page revalidate each minute, and those regenerations hung on Workers.
 * The layout picks the season in the browser; see buildSeasonBootScript and /api/season.
 */

const SETTINGS_TTL_MS = 60_000;

const globalForSeason = globalThis as typeof globalThis & {
  campusloopActiveSeason?: { value: SeasonSetting; expires: number };
};

async function loadSeasonSetting(): Promise<string | null> {
  const row = await getDb().query.platformSettings.findFirst({
    where: eq(platformSettings.key, SEASON_SETTING_KEY),
  });
  return row?.value ?? null;
}

/** Never throws: a database hiccup keeps the last known value, else "auto". */
export async function getSeasonSetting({ fresh = false }: { fresh?: boolean } = {}): Promise<SeasonSetting> {
  const hit = globalForSeason.campusloopActiveSeason;
  if (!fresh && hit && hit.expires > Date.now()) return hit.value;

  let value: SeasonSetting;
  try {
    value = parseSeasonSetting(await loadSeasonSetting());
  } catch (error) {
    console.error("[seasons] Failed to load the active season setting:", error);
    value = hit?.value ?? "auto";
  }
  globalForSeason.campusloopActiveSeason = { value, expires: Date.now() + SETTINGS_TTL_MS };
  return value;
}

/** Saves "auto", "off" or a season id. Unknown values are stored as "auto". */
export async function saveSeasonSetting(input: unknown): Promise<SeasonSetting> {
  const value = parseSeasonSetting(typeof input === "string" ? input : null);
  await getDb()
    .insert(platformSettings)
    .values({ key: SEASON_SETTING_KEY, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: platformSettings.key, set: { value, updatedAt: new Date() } });
  // This isolate sees the change at once; others within SETTINGS_TTL_MS.
  globalForSeason.campusloopActiveSeason = { value, expires: Date.now() + SETTINGS_TTL_MS };
  return value;
}

/** Test hook. */
export function clearSeasonSettingCache() {
  globalForSeason.campusloopActiveSeason = undefined;
}

/** The season to render right now, with the admin setting applied. */
export async function getServerSeason(now: Date | number = Date.now()): Promise<{
  setting: SeasonSetting;
  season: SeasonDefinition | null;
  /** The timestamp the season was picked at; pass it on so labels match on both sides. */
  now: number;
}> {
  const setting = await getSeasonSetting();
  const at = typeof now === "number" ? now : now.getTime();
  return { setting, season: getActiveSeason(at, setting), now: at };
}
