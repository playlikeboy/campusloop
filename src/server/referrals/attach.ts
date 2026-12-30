import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/server/db";
import { userProfiles } from "@/server/db/schema";
import { creditInviteSafely } from "./credit";

export interface AttachInviterInput {
  /** The profile that just finished onboarding. */
  profileId: string;
  /** Its auth user id, so a member can never invite themself. */
  userId: string;
  /** From the invite cookie or the "Who invited you?" field (resolveInviterUsername). */
  inviterUsername: string | null;
  /** False when the profile had already finished onboarding: no join credit then. */
  isNewJoin: boolean;
  /** A confirmed college email: pays the inviter's verification bonus too. */
  verified: boolean;
}

/**
 * Records who invited a new member and credits the invite. The only path for
 * both the invite cookie and the typed "Who invited you?" answer, so both go
 * through the same anti-abuse checks in creditInviteOnJoin.
 *
 * The inviter is claimed with one guarded UPDATE ... RETURNING: only the
 * request that sets referred_by_id goes on to credit, so a double submit (or
 * two tabs) cannot credit the same invite twice. The ledger insert in
 * creditInviteOnJoin is a second, independent at-most-once guard.
 */
export async function attachInviter(input: AttachInviterInput): Promise<{ claimed: boolean; inviterId: string | null }> {
  const { profileId, userId, inviterUsername, isNewJoin, verified } = input;
  const db = getDb();
  let inviterId: string | null = null;
  if (inviterUsername && isNewJoin) {
    const found = await db.query.userProfiles.findFirst({
      where: eq(userProfiles.username, inviterUsername),
      columns: { id: true, userId: true },
    });
    if (found && found.userId !== userId && found.id !== profileId) inviterId = found.id;
  }

  let claimed = false;
  if (inviterId) {
    const rows = await db
      .update(userProfiles)
      .set({ referredById: inviterId })
      .where(and(eq(userProfiles.id, profileId), isNull(userProfiles.referredById)))
      .returning({ id: userProfiles.id });
    claimed = rows.length > 0;
  }
  if (claimed || verified) {
    // Both sides get Loop Points on join; a verified college email also pays
    // the inviter's verification bonus straight away. Both steps are no-ops
    // when there is nothing (or nothing new) to credit.
    await creditInviteSafely(profileId, { join: claimed, verified });
  }
  return { claimed, inviterId };
}
