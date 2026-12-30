/**
 * Optional Telegram DM alerts for members who linked @campusloopbot and left
 * "DM alerts" on. One more channel next to web push and email: the caller has
 * already applied the student's notification preferences and mutes.
 * Fire-and-forget, never throws, never includes message text, and at most one
 * alert per kind per member every 10 minutes (chat bursts collapse into one).
 */

import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/server/db";
import { telegramLinks } from "@/server/db/schema";
import { runInBackground } from "@/server/platform/background";
import { getRedis } from "@/server/platform/redis";
import { createTelegramApi } from "./api";
import { dmAlertMessage } from "./messages";

export type DmAlertKind = "message" | "match" | "ask" | "invite" | "reply" | "mention";

const THROTTLE_SEC = 10 * 60;
const MAX_RECIPIENTS = 25;

/** Notification type -> DM alert kind, for the types that get one. */
export function dmKindForNotification(type: string): DmAlertKind | null {
  if (type === "MESSAGE") return "message";
  if (type === "MATCH") return "match";
  if (type === "REPLY") return "reply";
  if (type === "MENTION") return "mention";
  return null;
}

async function send(profileIds: string[], kind: DmAlertKind): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || profileIds.length === 0) return;
  const rows = await getDb()
    .select({ profileId: telegramLinks.profileId, telegramUserId: telegramLinks.telegramUserId })
    .from(telegramLinks)
    .where(and(inArray(telegramLinks.profileId, profileIds.slice(0, MAX_RECIPIENTS)), eq(telegramLinks.dmAlerts, true)));
  if (rows.length === 0) return;
  const api = createTelegramApi(token);
  const redis = getRedis();
  for (const row of rows) {
    if (redis) {
      const fresh = await redis.set(`tg:dm:${row.profileId}:${kind}`, 1, { nx: true, ex: THROTTLE_SEC }).catch(() => "OK");
      if (fresh !== "OK") continue;
    }
    await api.sendMessage(row.telegramUserId, dmAlertMessage(kind));
  }
}

export function sendTelegramDmAlert(profileIds: string | string[], kind: DmAlertKind): void {
  try {
    if (!process.env.TELEGRAM_BOT_TOKEN) return;
    const ids = Array.isArray(profileIds) ? profileIds : [profileIds];
    runInBackground(send(ids, kind), `telegram dm ${kind}`);
  } catch {
    // Never affect the caller.
  }
}
