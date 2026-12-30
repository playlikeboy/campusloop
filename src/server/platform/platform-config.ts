import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/server/db";
import { platformSettings } from "@/server/db/schema";
import { getRedis } from "./redis";

const SETTING_KEY = "show_seeded_posts";
const REDIS_KEY = "platform:config:show_seeded_posts";

// In-memory process cache with short TTL (10 seconds) for ultra-fast checks during SSR and requests
let cachedValue: boolean | null = null;
let cacheExpiry = 0;

export async function getShowSeededPosts(): Promise<boolean> {
  const now = Date.now();
  if (cachedValue !== null && now < cacheExpiry) {
    return cachedValue;
  }

  // 1. Try Redis (sub-5ms)
  try {
    const redis = getRedis();
    if (redis) {
      const val = await redis.get<string | boolean>(REDIS_KEY);
      if (val !== null && val !== undefined) {
        const boolVal = val === true || val === "true" || val === "1";
        cachedValue = boolVal;
        cacheExpiry = now + 10_000;
        return boolVal;
      }
    }
  } catch {
    // Non-fatal Redis fallback
  }

  // 2. Try Postgres
  try {
    const db = getDb();
    const row = await db.query.platformSettings.findFirst({
      where: eq(platformSettings.key, SETTING_KEY),
    });

    if (row) {
      const boolVal = row.value === "true" || row.value === "1";
      cachedValue = boolVal;
      cacheExpiry = now + 10_000;
      return boolVal;
    }
  } catch {
    // Table or DB fallback
  }

  // Default: true (active as requested by user)
  cachedValue = true;
  cacheExpiry = now + 10_000;
  return true;
}

export async function setShowSeededPosts(enabled: boolean): Promise<boolean> {
  const valueStr = enabled ? "true" : "false";
  cachedValue = enabled;
  cacheExpiry = Date.now() + 10_000;

  // 1. Write to Postgres
  try {
    const db = getDb();
    await db
      .insert(platformSettings)
      .values({
        key: SETTING_KEY,
        value: valueStr,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: platformSettings.key,
        set: {
          value: valueStr,
          updatedAt: new Date(),
        },
      });
  } catch (err) {
    console.error("[PlatformConfig] Failed to save setting in Postgres:", err);
  }

  // 2. Write to Redis
  try {
    const redis = getRedis();
    if (redis) {
      await redis.set(REDIS_KEY, valueStr);
    }
  } catch (err) {
    console.error("[PlatformConfig] Failed to save setting in Redis:", err);
  }

  return enabled;
}

// ─── Seeded post mix ─────────────────────────────────────────────────────
// Stored in platform_settings next to show_seeded_posts. Read through the same
// short isolate cache; Postgres only (these change rarely, from Admin).

/** Largest share of a feed page that seeded posts may take (0.2 = 1 in 5). */
export const SEEDED_RATIO_KEY = "seeded_ratio";
/** Real posts at a campus in 7 days at which that campus sees no seeded posts at all. */
export const SEEDED_OFF_THRESHOLD_KEY = "seeded_off_threshold";

export const SEEDED_MIX_DEFAULTS = { ratio: 0.2, offThreshold: 20 } as const;

export type SeededMixConfig = { ratio: number; offThreshold: number };

let mixCache: { value: SeededMixConfig; expires: number } | null = null;

/** Clamps stored strings to sane values; anything unreadable falls back to the default. */
export function parseSeededMix(raw: { ratio?: string | null; offThreshold?: string | null }): SeededMixConfig {
  const ratio = Number(raw.ratio);
  const threshold = Number(raw.offThreshold);
  return {
    ratio:
      raw.ratio != null && raw.ratio !== "" && Number.isFinite(ratio)
        ? Math.min(1, Math.max(0, ratio))
        : SEEDED_MIX_DEFAULTS.ratio,
    offThreshold:
      raw.offThreshold != null && raw.offThreshold !== "" && Number.isFinite(threshold)
        ? Math.max(0, Math.floor(threshold))
        : SEEDED_MIX_DEFAULTS.offThreshold,
  };
}

export async function getSeededMixConfig(): Promise<SeededMixConfig> {
  const now = Date.now();
  if (mixCache && now < mixCache.expires) return mixCache.value;
  let value: SeededMixConfig = { ...SEEDED_MIX_DEFAULTS };
  try {
    const rows = await getDb()
      .select({ key: platformSettings.key, value: platformSettings.value })
      .from(platformSettings)
      .where(inArray(platformSettings.key, [SEEDED_RATIO_KEY, SEEDED_OFF_THRESHOLD_KEY]));
    const map = new Map(rows.map((r) => [r.key, r.value]));
    value = parseSeededMix({ ratio: map.get(SEEDED_RATIO_KEY), offThreshold: map.get(SEEDED_OFF_THRESHOLD_KEY) });
  } catch {
    // Table or DB unavailable: defaults.
  }
  mixCache = { value, expires: now + 60_000 };
  return value;
}

export async function setSeededMixConfig(next: Partial<SeededMixConfig>): Promise<SeededMixConfig> {
  const current = await getSeededMixConfig();
  const value = parseSeededMix({
    ratio: String(next.ratio ?? current.ratio),
    offThreshold: String(next.offThreshold ?? current.offThreshold),
  });
  const db = getDb();
  for (const [key, v] of [
    [SEEDED_RATIO_KEY, String(value.ratio)],
    [SEEDED_OFF_THRESHOLD_KEY, String(value.offThreshold)],
  ] as const) {
    await db
      .insert(platformSettings)
      .values({ key, value: v, updatedAt: new Date() })
      .onConflictDoUpdate({ target: platformSettings.key, set: { value: v, updatedAt: new Date() } });
  }
  mixCache = { value, expires: Date.now() + 60_000 };
  return value;
}
