import "server-only";

import { createHmac } from "node:crypto";
import { and, eq, gte } from "drizzle-orm";
import { getDb } from "@/server/db";
import { askSettings, notifications } from "@/server/db/schema";
import { runInBackground } from "@/server/platform/background";
import { pushExpoToUsers } from "@/server/notifications/expo-push";
import { pushToUser } from "@/server/notifications/push-dispatch";
import { DEFAULT_ASK_PROMPT } from "@/lib/ask/rules";

export const ASK_INBOX_PATH = "/ask";

function askPepper(): string {
  const value = process.env.ANON_PEPPER;
  if (value && value.length >= 16) return value;
  if (process.env.NODE_ENV === "production") {
    throw new Error("Missing required secret ANON_PEPPER.");
  }
  return "ANON_PEPPER-development-only-secret";
}

/** Salted, one-way hash of the sender's network identity. Never shown, never reversed. */
export function askSenderHash(req: Request): string {
  const ip =
    req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const ua = (req.headers.get("user-agent") || "").slice(0, 300);
  return createHmac("sha256", askPepper()).update(`ask|${ip}|${ua}`).digest("hex");
}

/** Turns the link on for a student the first time they open their inbox. */
export async function ensureAskSettings(profileId: string) {
  const db = getDb();
  await db.insert(askSettings).values({ profileId, enabled: true, promptId: DEFAULT_ASK_PROMPT }).onConflictDoNothing();
  const row = await db.query.askSettings.findFirst({ where: eq(askSettings.profileId, profileId) });
  return row ?? { profileId, enabled: true, promptId: DEFAULT_ASK_PROMPT };
}

const NOTIFY_QUIET_MS = 10 * 60 * 1000;

/**
 * Tells the owner a new message arrived. The notification and push say only
 * that a message arrived: the message text never goes into a push payload.
 * While an earlier alert is unread and under 10 minutes old, no new one is sent.
 */
export async function notifyAskMessage(recipientId: string): Promise<void> {
  const db = getDb();
  const recent = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, recipientId),
        eq(notifications.type, "REMINDER"),
        eq(notifications.referenceId, ASK_INBOX_PATH),
        eq(notifications.isRead, false),
        gte(notifications.createdAt, new Date(Date.now() - NOTIFY_QUIET_MS))
      )
    )
    .limit(1);
  if (recent.length > 0) return;

  await db.insert(notifications).values({
    userId: recipientId,
    actorId: recipientId,
    type: "REMINDER",
    referenceId: ASK_INBOX_PATH,
    previewText: "You got a new anonymous message. Tap to read it.",
  });
  runInBackground(pushToUser(recipientId), "ask message push");
  runInBackground(
    pushExpoToUsers([recipientId], { type: "REMINDER", actorId: recipientId, referenceId: ASK_INBOX_PATH }),
    "ask message expo push"
  );
}
