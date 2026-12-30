import { inArray, sql } from "drizzle-orm";
import type { getDb } from "@/server/db";
import { platformSettings } from "@/server/db/schema";
import { DEFAULT_SETTINGS, type NudgeSettings, normalizeSettings } from "@/lib/nudges/engine";

/**
 * Nudge settings in platform_settings, like the other admin toggles.
 * - nudges_autopilot: "on" | "off" (missing = off). The kill switch.
 * - nudges_config: JSON caps, quiet hours, per-template switches, paused triggers.
 * - nudges_last_run: ISO time of the last autopilot pass (run lock, see claimAutopilotRun).
 * - nudges_new_member_autopilot: "on" | "off" (missing = ON). Lets the
 *   autopilot send the always-on templates (ALWAYS_ON_TEMPLATE_KEYS) while
 *   nudges_autopilot is off: new members up to 7 days old, and members who
 *   stopped in the middle of a course. Same caps, quiet hours, dedupe and
 *   real-count rules.
 */
export const AUTOPILOT_KEY = "nudges_autopilot";
export const CONFIG_KEY = "nudges_config";
export const LAST_RUN_KEY = "nudges_last_run";
export const NEW_MEMBER_AUTOPILOT_KEY = "nudges_new_member_autopilot";

type Db = ReturnType<typeof getDb>;

export interface StoredNudgeSettings extends NudgeSettings {
  /** Template key to the ISO time an admin resumed it; the pruner ignores sends before then. */
  resumed: Record<string, string>;
  /** New-member autopilot (see NEW_MEMBER_AUTOPILOT_KEY). On unless an admin turned it off. */
  newMemberAutopilot: boolean;
}

/** Missing or anything but "off" means on. */
export function parseNewMemberAutopilot(value: string | null | undefined): boolean {
  return value !== "off";
}

export async function getNudgeSettings(db: Db): Promise<StoredNudgeSettings> {
  try {
    const rows = await db
      .select({ key: platformSettings.key, value: platformSettings.value })
      .from(platformSettings)
      .where(inArray(platformSettings.key, [AUTOPILOT_KEY, CONFIG_KEY, NEW_MEMBER_AUTOPILOT_KEY]));
    const map = new Map(rows.map((r) => [r.key, r.value]));
    let raw: unknown = {};
    try {
      raw = JSON.parse(map.get(CONFIG_KEY) ?? "{}");
    } catch {
      raw = {};
    }
    const settings = normalizeSettings(raw, map.get(AUTOPILOT_KEY) === "on");
    const resumedRaw = (raw as { resumed?: unknown }).resumed;
    const resumed: Record<string, string> = {};
    if (resumedRaw && typeof resumedRaw === "object") {
      for (const [k, v] of Object.entries(resumedRaw as Record<string, unknown>)) if (typeof v === "string") resumed[k] = v;
    }
    return { ...settings, resumed, newMemberAutopilot: parseNewMemberAutopilot(map.get(NEW_MEMBER_AUTOPILOT_KEY)) };
  } catch (error) {
    console.error("[nudges] settings load failed:", error);
    // Fail closed: nothing automatic when settings cannot be read.
    return { ...DEFAULT_SETTINGS, resumed: {}, newMemberAutopilot: false };
  }
}

async function put(db: Db, key: string, value: string) {
  await db
    .insert(platformSettings)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: platformSettings.key, set: { value, updatedAt: new Date() } });
}

/** Saves everything except the kill switch. */
export async function saveNudgeConfig(db: Db, settings: StoredNudgeSettings): Promise<void> {
  const { autopilot: _autopilot, newMemberAutopilot: _newMember, ...config } = settings;
  await put(db, CONFIG_KEY, JSON.stringify(config));
}

export async function setAutopilot(db: Db, on: boolean): Promise<void> {
  await put(db, AUTOPILOT_KEY, on ? "on" : "off");
}

export async function setNewMemberAutopilot(db: Db, on: boolean): Promise<void> {
  await put(db, NEW_MEMBER_AUTOPILOT_KEY, on ? "on" : "off");
}

/**
 * Takes the autopilot run slot when the last pass was at least `minGapMs`
 * ago, in one statement, so two overlapping cron calls cannot both run.
 */
export async function claimAutopilotRun(db: Db, now: Date, minGapMs = 50 * 60 * 1000): Promise<boolean> {
  const value = now.toISOString();
  const cutoff = new Date(now.getTime() - minGapMs).toISOString();
  const rows = await db
    .insert(platformSettings)
    .values({ key: LAST_RUN_KEY, value, updatedAt: now })
    .onConflictDoUpdate({
      target: platformSettings.key,
      set: { value, updatedAt: now },
      setWhere: sql`${platformSettings.value} < ${cutoff}`,
    })
    .returning({ key: platformSettings.key });
  return rows.length > 0;
}

export async function getLastAutopilotRun(db: Db): Promise<string | null> {
  try {
    const rows = await db
      .select({ value: platformSettings.value })
      .from(platformSettings)
      .where(inArray(platformSettings.key, [LAST_RUN_KEY]));
    return rows[0]?.value ?? null;
  } catch {
    return null;
  }
}
