"use server";

import { revalidatePath } from "next/cache";
import { type MemberAccessSettings, normalizeMemberAccess } from "@/lib/account/trust";
import { recordAdminAction } from "@/server/admin/audit";
import { getMemberAccess, saveMemberAccess } from "@/server/auth/trust-server";
import { requireAdminProfile } from "@/app/admin/_lib/guard";

/** Saves the member access settings. Other Worker isolates pick it up within 60s. */
export async function updateMemberAccess(input: MemberAccessSettings): Promise<MemberAccessSettings> {
  const { db, profile } = await requireAdminProfile();
  const before = await getMemberAccess().catch(() => null);
  const saved = await saveMemberAccess(normalizeMemberAccess(input));
  await recordAdminAction(db, profile, {
    action: "SETTING_CHANGE",
    targetType: "SETTING",
    targetId: "member_access",
    targetLabel: "Member access",
    before: before as unknown as Record<string, unknown>,
    after: saved as unknown as Record<string, unknown>,
  });
  console.info(`[admin/access] member access updated by ${profile.id}`);
  revalidatePath("/admin/access");
  return saved;
}
