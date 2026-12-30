import "server-only";

import { and, eq, gte, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { aiBuddyActions, type UserProfile, userProfiles } from "@/server/db/schema";
import { askLoopy, describeAttempts } from "./ask";
import { LIMITS } from "@/lib/ai-buddy/config";
import { buildMemberContext } from "./context";
import { ensureDirectConversation, sendBuddyMessage } from "./deliver";
import { isRealMember } from "./eligibility";
import { isBehaviourOn, isPersonaOn } from "./settings";
import { getBuddyProfile, getBuddySettings, logAction } from "./store";

/**
 * One welcome DM per member, ever. The "WELCOME / DONE" row is written first
 * and a unique index (drizzle/manual/0022_ai_buddy.sql) rejects a second one,
 * so two cron runs or a cron run plus the onboarding hook can't both send.
 */
export async function sendBuddyWelcome(member: UserProfile): Promise<"sent" | "skipped" | "failed"> {
  const settings = await getBuddySettings();
  if (!isBehaviourOn(settings, "welcome") || !isPersonaOn(settings, "loopy")) return "skipped";
  if (!isRealMember(member) || !member.onboardingCompleted) return "skipped";
  const buddy = await getBuddyProfile();
  if (!buddy) return "skipped";

  const context = await buildMemberContext(member);
  const outcome = await askLoopy({ mode: "welcome_dm", context, text: "A new member just finished onboarding." });
  if (!outcome.ok || outcome.skip) {
    // Not claimed: the next cron run tries again (e.g. after the key is added).
    if (outcome.ok || outcome.reason !== "no_key") {
      await logAction({
        kind: "WELCOME",
        status: "FAILED",
        targetUserId: member.id,
        detail: outcome.ok ? "model chose to skip" : describeAttempts(outcome),
        usage: outcome.usage,
        costUsd: outcome.costUsd,
      });
    }
    return outcome.ok ? "skipped" : "failed";
  }

  const conversationId = await ensureDirectConversation(buddy.id, member.id);
  const claimed = await logAction({
    kind: "WELCOME",
    persona: "loopy",
    targetUserId: member.id,
    refId: conversationId,
    refUrl: `/chat?c=${conversationId}`,
    outputPreview: outcome.reply,
    detail: describeAttempts(outcome),
    usage: outcome.usage,
    costUsd: outcome.costUsd,
    provider: outcome.provider,
    model: outcome.model,
  });
  if (!claimed) return "skipped";
  await sendBuddyMessage(conversationId, buddy.id, outcome.reply);
  return "sent";
}

/** Members who finished onboarding in the last 48 h and have no welcome yet. */
export async function sweepWelcomes({ now = new Date(), dryRun = false, max = 3 } = {}) {
  const since = new Date(now.getTime() - LIMITS.welcomeWindowHours * 60 * 60 * 1000);
  const rows = await getDb()
    .select()
    .from(userProfiles)
    .where(
      and(
        eq(userProfiles.onboardingCompleted, true),
        eq(userProfiles.status, "ACTIVE"),
        eq(userProfiles.isSeeded, false),
        eq(userProfiles.isAi, false),
        gte(userProfiles.createdAt, since),
        sql`not exists (select 1 from ${aiBuddyActions} a where a.target_user_id = ${userProfiles.id} and a.kind = 'WELCOME' and (a.status = 'DONE' or (a.status = 'FAILED' and a.created_at > now() - interval '6 hours')))`
      )
    )
    .orderBy(userProfiles.createdAt)
    .limit(max);
  if (dryRun) return { sent: 0, planned: rows.map((r) => r.username) };
  let sent = 0;
  for (const row of rows) {
    if ((await sendBuddyWelcome(row)) === "sent") sent += 1;
  }
  return { sent, planned: rows.map((r) => r.username) };
}
