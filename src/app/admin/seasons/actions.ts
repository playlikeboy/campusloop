"use server";

import { revalidatePath } from "next/cache";
import { recordAdminAction } from "@/server/admin/audit";
import type { SeasonSetting } from "@/lib/seasons";
import { getSeasonSetting, saveSeasonSetting } from "@/server/seasons/server";
import { requireAdminProfile } from "@/app/admin/_lib/guard";

/** Saves "auto", "off" or a season id. Other Worker isolates pick it up within 60s. */
export async function updateActiveSeason(input: string): Promise<SeasonSetting> {
  const { db, profile } = await requireAdminProfile();
  const before = await getSeasonSetting({ fresh: true }).catch(() => null);
  const saved = await saveSeasonSetting(input);
  await recordAdminAction(db, profile, { action: "SETTING_CHANGE", targetType: "SETTING", targetId: "season", targetLabel: "Season", before: { season: before }, after: { season: saved } });
  console.info(`[admin/seasons] active season set to "${saved}" by ${profile.id}`);
  revalidatePath("/admin/seasons");
  return saved;
}
