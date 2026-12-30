"use server";

import { revalidatePath } from "next/cache";
import { recordAdminAction } from "@/server/admin/audit";
import { assertAdminRateLimit } from "@/server/admin/rate-limit";
import { getShowSeededPosts, setShowSeededPosts } from "@/server/platform/platform-config";
import { type BannerTone, FLAG_KEYS, getPlatformFlags, savePlatformFlag } from "@/server/platform/platform-flags";
import { requireAdminProfile } from "@/app/admin/_lib/guard";

export type SettingResult = { ok: true; message: string } | { ok: false; error: string };

async function guarded(run: (admin: Awaited<ReturnType<typeof requireAdminProfile>>) => Promise<string>): Promise<SettingResult> {
  try {
    const ctx = await requireAdminProfile();
    assertAdminRateLimit(ctx.profile.id, "destructive");
    const message = await run(ctx);
    revalidatePath("/admin/settings");
    return { ok: true, message };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Something went wrong" };
  }
}

export async function saveMaintenanceBanner(input: { enabled: boolean; message: string; tone: BannerTone }): Promise<SettingResult> {
  return guarded(async ({ db, profile }) => {
    const message = String(input?.message ?? "").replace(/\s+/g, " ").trim().slice(0, 280);
    const tone: BannerTone = input?.tone === "warning" || input?.tone === "danger" ? input.tone : "info";
    const enabled = input?.enabled === true;
    if (enabled && message.length < 3) throw new Error("Write the banner text first.");
    const before = (await getPlatformFlags({ fresh: true })).maintenance;
    const after = { enabled, message, tone };
    await savePlatformFlag(FLAG_KEYS.maintenance, JSON.stringify(after));
    await recordAdminAction(db, profile, { action: "SETTING_CHANGE", targetType: "SETTING", targetId: FLAG_KEYS.maintenance, targetLabel: "Maintenance banner", before, after });
    return enabled ? "Banner is live" : "Banner turned off";
  });
}

export async function setSignupsOpen(open: boolean): Promise<SettingResult> {
  return guarded(async ({ db, profile }) => {
    const before = (await getPlatformFlags({ fresh: true })).signupsOpen;
    await savePlatformFlag(FLAG_KEYS.signupsOpen, open ? "true" : "false");
    await recordAdminAction(db, profile, { action: "SETTING_CHANGE", targetType: "SETTING", targetId: FLAG_KEYS.signupsOpen, targetLabel: "Sign-ups open", before: { open: before }, after: { open } });
    return open ? "Sign-ups are open" : "Sign-ups paused";
  });
}

export async function setSeededPostsVisible(visible: boolean): Promise<SettingResult> {
  return guarded(async ({ db, profile }) => {
    const before = await getShowSeededPosts();
    await setShowSeededPosts(visible === true);
    await recordAdminAction(db, profile, { action: "SETTING_CHANGE", targetType: "SETTING", targetId: "show_seeded_posts", targetLabel: "Seeded posts in feeds", before: { visible: before }, after: { visible } });
    return visible ? "Seeded posts are shown" : "Seeded posts are hidden";
  });
}
