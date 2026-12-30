import { eq, sql } from "drizzle-orm";
import { LP_ACTION_REWARDS } from "@/config/gamification";
import { getDb } from "@/server/db";
import { referralCredits, userProfiles } from "@/server/db/schema";
import { awardPoints } from "@/server/social/gamification-server";
import { invalidateProfileCache } from "@/server/platform/server-cache";
import { logAdminEvent } from "@/server/telegram/admin-log";
import { sendTelegramDmAlert } from "@/server/telegram/dm-alerts";
import { checkInviteCredit, type InviteParty, REFERRAL_DAILY_CREDIT_CAP } from "@/lib/referrals/invite";

/**
 * Credits an inviter for one member who joined through their link: one more
 * invite on their count and the referral Loop Points, plus the welcome Loop
 * Points for the invited member.
 *
 * Callers do not call this directly: `creditInviteOnJoin` decides eligibility
 * and claims the credit in the ledger first, so it is paid at most once.
 */
export async function creditInviter(inviterProfileId: string, invitedProfileId?: string) {
  const db = getDb();
  const [inviter] = await db
    .update(userProfiles)
    .set({ referralCount: sql`${userProfiles.referralCount} + 1` })
    .where(eq(userProfiles.id, inviterProfileId))
    .returning({ userId: userProfiles.userId });

  // An invite is a rare, deliberate event: it is not subject to the per-action
  // cooldown or the daily caps that guard likes and comments. The referral
  // ledger caps invites per inviter per day instead.
  await awardPoints(inviterProfileId, LP_ACTION_REWARDS.REFERRAL_SIGNUP, "REFERRAL_SIGNUP", {
    actorId: invitedProfileId,
    referenceId: invitedProfileId,
    bypassCaps: true,
  });
  if (inviter?.userId) invalidateProfileCache(inviter.userId);

  // The friend who joined gets a reward too, so both sides of an invite win.
  if (invitedProfileId) {
    await awardPoints(invitedProfileId, LP_ACTION_REWARDS.REFERRAL_WELCOME, "REFERRAL_WELCOME", {
      referenceId: inviterProfileId,
      bypassCaps: true,
    });
    logAdminEvent({ type: "invite", inviterId: inviterProfileId, invitedId: invitedProfileId });
    sendTelegramDmAlert(inviterProfileId, "invite");
  }
}

export type ReferralCreditOutcome = { credited: true; inviterId: string } | { credited: false; reason: string };

const partyColumns = { id: true, userId: true, email: true, status: true, isAi: true, referredById: true } as const;

/**
 * Credits the inviter of `invitedProfileId` for a finished onboarding.
 *
 * Runs the anti-abuse checks (`checkInviteCredit`), then claims the credit with
 * one INSERT ... ON CONFLICT DO NOTHING RETURNING that also enforces the daily
 * cap. Only the request whose insert returns a row pays out, so two parallel
 * onboarding submissions can never credit the same invite twice.
 */
export async function creditInviteOnJoin(invitedProfileId: string): Promise<ReferralCreditOutcome> {
  const db = getDb();
  const invited = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.id, invitedProfileId),
    columns: partyColumns,
  });
  if (!invited?.referredById) return { credited: false, reason: "no_inviter" };
  const inviter = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.id, invited.referredById),
    columns: partyColumns,
  });

  const decision = checkInviteCredit({
    inviter: (inviter as InviteParty | undefined) ?? null,
    invited: invited as InviteParty,
  });
  if (!decision.ok || !inviter) return { credited: false, reason: decision.ok ? "no_inviter" : decision.reason };

  const points = LP_ACTION_REWARDS.REFERRAL_SIGNUP;
  const claimed = await db.execute(sql`
    INSERT INTO ${referralCredits} (id, inviter_id, invited_id, kind, points)
    SELECT gen_random_uuid()::text, ${inviter.id}, ${invited.id}, 'JOIN', ${points}
    WHERE (
      SELECT count(*) FROM ${referralCredits}
      WHERE inviter_id = ${inviter.id} AND kind = 'JOIN' AND created_at > now() - interval '1 day'
    ) < ${REFERRAL_DAILY_CREDIT_CAP}
    ON CONFLICT (invited_id, kind) DO NOTHING
    RETURNING id
  `);
  if (!claimed.rows?.length) return { credited: false, reason: "already_credited_or_daily_cap" };

  await creditInviter(inviter.id, invited.id);
  return { credited: true, inviterId: inviter.id };
}

/**
 * Pays the inviter a bonus when the member they invited verifies (college
 * email, GitHub Student or an admin). Only invites that were credited on join
 * qualify, so every anti-abuse check above still applies. At most once per
 * invited member, enforced by the same unique ledger index.
 */
export async function creditInviteOnVerify(invitedProfileId: string): Promise<ReferralCreditOutcome> {
  const db = getDb();
  const points = LP_ACTION_REWARDS.REFERRAL_VERIFIED_BONUS;
  const claimed = await db.execute(sql`
    INSERT INTO ${referralCredits} (id, inviter_id, invited_id, kind, points)
    SELECT gen_random_uuid()::text, j.inviter_id, j.invited_id, 'VERIFIED', ${points}
    FROM ${referralCredits} j
    JOIN user_profiles inviter ON inviter.id = j.inviter_id AND inviter.status = 'ACTIVE'
    WHERE j.invited_id = ${invitedProfileId} AND j.kind = 'JOIN'
    ON CONFLICT (invited_id, kind) DO NOTHING
    RETURNING inviter_id
  `);
  const inviterId = (claimed.rows?.[0] as { inviter_id?: string } | undefined)?.inviter_id;
  if (!inviterId) return { credited: false, reason: "not_credited_on_join_or_already_paid" };

  await awardPoints(inviterId, points, "REFERRAL_VERIFIED_BONUS", {
    actorId: invitedProfileId,
    referenceId: invitedProfileId,
    bypassCaps: true,
  });
  const inviter = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.id, inviterId),
    columns: { userId: true },
  });
  if (inviter?.userId) invalidateProfileCache(inviter.userId);
  return { credited: true, inviterId };
}

/** Both steps for a member who may just have joined and verified at once. Never throws. */
export async function creditInviteSafely(
  invitedProfileId: string,
  steps: { join?: boolean; verified?: boolean }
): Promise<void> {
  try {
    if (steps.join) await creditInviteOnJoin(invitedProfileId);
    if (steps.verified) await creditInviteOnVerify(invitedProfileId);
  } catch (error) {
    console.error("[invite] Failed to credit inviter:", error);
  }
}
