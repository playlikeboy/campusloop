import "server-only";

import { eq, inArray } from "drizzle-orm";
import type { getDb } from "@/server/db";
import { devicePushTokens, notifications } from "@/server/db/schema";
import { sendEmail } from "@/server/platform/email";
import { buildCampaignMessage } from "@/server/email-campaigns/queue";
import type { CampaignContent, CampaignVariables } from "@/lib/email-campaigns/render";
import { type ExpoMessage, isExpoPushToken, sendExpoMessages } from "@/server/notifications/expo-push";
import { cleanNotificationSnippet } from "@/server/notifications/notifications";
import { pushToUser } from "@/server/notifications/push-dispatch";

/**
 * Delivery through the existing channels:
 * - push: an in-app REMINDER notification row (what the list shows), a web
 *   push with the nudge's own title and body (an explicit payload, so the
 *   generic "CampusLoop" title from notification-copy is not used), and Expo
 *   pushes for the Android app with the same title and body.
 * - email: the Admin -> Emails renderer, with the unsubscribe link and
 *   List-Unsubscribe headers, sent through sendEmail.
 *
 * Telegram is not a channel yet: src/lib/telegram has DM alerts for fixed
 * kinds only, no "send this text to a linked member" helper.
 */

type Db = ReturnType<typeof getDb>;

export const NUDGE_EMAIL_FROM = "hello@mail.campusloop.space";

/** The tracked link: records the click, then redirects to the nudge's in-app URL. */
export function trackedPath(sendId: string): string {
  return `/api/nudges/c/${encodeURIComponent(sendId)}`;
}

export interface PushDelivery {
  sendId: string;
  profileId: string;
  templateKey: string;
  title: string;
  body: string;
  /** The in-app destination, used directly by the Android app. */
  url: string;
}

export async function deliverPush(db: Db, d: PushDelivery): Promise<void> {
  const link = trackedPath(d.sendId);
  await db.insert(notifications).values({
    userId: d.profileId,
    actorId: d.profileId,
    type: "REMINDER",
    referenceId: link,
    previewText: cleanNotificationSnippet(`${d.title}. ${d.body}`, 200),
  });

  await pushToUser(d.profileId, "normal", {
    title: d.title,
    body: d.body,
    url: link,
    type: "REMINDER",
    tag: `NUDGE:${d.templateKey}`.slice(0, 120),
    icon: null,
  });

  try {
    const tokens = await db
      .select({ token: devicePushTokens.expoToken })
      .from(devicePushTokens)
      .where(eq(devicePushTokens.profileId, d.profileId));
    const messages: ExpoMessage[] = tokens
      .filter((t) => isExpoPushToken(t.token))
      .map((t) => ({
        to: t.token,
        title: d.title,
        body: d.body,
        data: { url: d.url, type: "REMINDER", referenceId: d.url },
        sound: "default",
        priority: "default",
        channelId: "default",
      }));
    const dead = await sendExpoMessages(messages);
    if (dead.length > 0) await db.delete(devicePushTokens).where(inArray(devicePushTokens.expoToken, dead));
  } catch {
    // App tokens are optional (table may be missing); the web push already went out.
  }
}

export interface EmailDelivery {
  sendId: string;
  profileId: string;
  email: string;
  content: CampaignContent;
  vars: Partial<CampaignVariables>;
  /** Test sends use a dummy unsubscribe token and a [Test] subject. */
  test?: boolean;
}

export async function deliverEmail(d: EmailDelivery): Promise<{ ok: boolean; error?: string }> {
  const content: CampaignContent = { ...d.content, buttonUrl: d.test ? d.content.buttonUrl : trackedPath(d.sendId) };
  const message = buildCampaignMessage(
    content,
    { profileId: d.profileId, email: d.email },
    d.vars,
    d.test ? () => "test-preview" : undefined
  );
  const result = await sendEmail({
    ...message,
    from: NUDGE_EMAIL_FROM,
    subject: d.test ? `[Test] ${message.subject}` : message.subject,
  });
  if (!result.success) return { ok: false, error: (result.error || "Send failed").slice(0, 300) };
  if (result.simulated && process.env.NODE_ENV === "production") {
    return { ok: false, error: "Email provider unavailable (send was only simulated)" };
  }
  return { ok: true };
}
