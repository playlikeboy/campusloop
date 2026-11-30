"use server";

import { revalidatePath } from "next/cache";
import type { SeasonSetting } from "@/lib/seasons";
import { saveSeasonSetting } from "@/lib/seasons/server";
import { requireAdminProfile } from "../_lib/guard";

/** Saves "auto", "off" or a season id. Other Worker isolates pick it up within 60s. */
export async function updateActiveSeason(input: string): Promise<SeasonSetting> {
  const { profile } = await requireAdminProfile();
  const saved = await saveSeasonSetting(input);
  console.info(`[admin/seasons] active season set to "${saved}" by ${profile.id}`);
  revalidatePath("/admin/seasons");
  return saved;
}
