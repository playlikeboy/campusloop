import "server-only";

import { inArray } from "drizzle-orm";
import { getDb } from "@/server/db";
import { platformSettings } from "@/server/db/schema";

/**
 * Kill switches owned by /admin/settings, stored in platform_settings:
 *   maintenance_banner  JSON { enabled, message, tone } shown above every app page
 *   signups_open        "true" | "false"; when false, new accounts can't finish onboarding
 * Read through a 30-second isolate cache, so a change reaches every isolate
 * within half a minute. Missing rows mean the defaults below.
 */

export type BannerTone = "info" | "warning" | "danger";
export type MaintenanceBanner = { enabled: boolean; message: string; tone: BannerTone };
export type PlatformFlags = { maintenance: MaintenanceBanner; signupsOpen: boolean };

export const FLAG_KEYS = { maintenance: "maintenance_banner", signupsOpen: "signups_open" } as const;

export const DEFAULT_FLAGS: PlatformFlags = {
  maintenance: { enabled: false, message: "", tone: "info" },
  signupsOpen: true,
};

const TTL_MS = 30_000;
let cached: { value: PlatformFlags; expires: number } | null = null;

/** Pure: parse stored values, falling back to defaults on anything odd. */
export function parseFlags(rows: { key: string; value: string }[]): PlatformFlags {
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const out: PlatformFlags = { maintenance: { ...DEFAULT_FLAGS.maintenance }, signupsOpen: DEFAULT_FLAGS.signupsOpen };
  const m = map.get(FLAG_KEYS.maintenance);
  if (m) {
    try {
      const j = JSON.parse(m) as Partial<MaintenanceBanner>;
      out.maintenance = {
        enabled: j.enabled === true,
        message: typeof j.message === "string" ? j.message.slice(0, 280) : "",
        tone: j.tone === "warning" || j.tone === "danger" ? j.tone : "info",
      };
    } catch {
      // keep default
    }
  }
  const s = map.get(FLAG_KEYS.signupsOpen);
  if (s !== undefined) out.signupsOpen = s !== "false";
  return out;
}

export async function getPlatformFlags({ fresh = false } = {}): Promise<PlatformFlags> {
  if (!fresh && cached && cached.expires > Date.now()) return cached.value;
  try {
    const rows = await getDb()
      .select({ key: platformSettings.key, value: platformSettings.value })
      .from(platformSettings)
      .where(inArray(platformSettings.key, [FLAG_KEYS.maintenance, FLAG_KEYS.signupsOpen]));
    const value = parseFlags(rows);
    cached = { value, expires: Date.now() + TTL_MS };
    return value;
  } catch {
    return cached?.value ?? DEFAULT_FLAGS;
  }
}

export async function savePlatformFlag(key: (typeof FLAG_KEYS)[keyof typeof FLAG_KEYS], value: string): Promise<void> {
  await getDb()
    .insert(platformSettings)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: platformSettings.key, set: { value, updatedAt: new Date() } });
  cached = null;
}
