/**
 * Small, conservative anti-spam rules for the group. Pure, so they are unit
 * tested. Admin checks happen in the handler, only once a message is flagged.
 *
 * - Anyone (not admin): invites to other Telegram groups (t.me/+..., t.me/joinchat/...)
 *   or classic crypto / "earn money" spam phrases.
 * - Members who joined in the last 24 hours: any link, or a forward from a channel.
 */

import type { TgMessage } from "./types";

const INVITE_LINK = /(?:t\.me|telegram\.me|telegram\.dog)\/(?:\+|joinchat\/)[\w-]+/i;
const ANY_LINK = /(?:https?:\/\/|www\.)\S+|(?:t\.me|telegram\.me)\/\S+/i;

/** Phrases seen in almost every crypto / task-scam blast. Keep this list short. */
export const SPAM_PHRASES: RegExp[] = [
  /\bearn\s+(?:money|\$?\d+[\d,]*|daily|from home)\b/i,
  /\b(?:crypto|bitcoin|btc|usdt|forex)\b[\s\S]{0,40}\b(?:profit|invest(?:ment)?|signals?|returns?|earn)\b/i,
  /\b(?:invest(?:ment)?|profit)\b[\s\S]{0,40}\b(?:crypto|bitcoin|btc|usdt|forex)\b/i,
  /\b(?:dm|message|inbox)\s+me\s+(?:for|to)\s+(?:earn|profit|invest)/i,
  /\bwork\s+from\s+home\b[\s\S]{0,40}\b(?:per\s+day|daily|\/day)\b/i,
];

export type SpamReason = "invite_link" | "spam_phrase" | "new_member_link" | "new_member_forward";

function messageText(message: TgMessage): string {
  return [message.text, message.caption].filter(Boolean).join("\n");
}

export function hasLink(message: TgMessage): boolean {
  const entities = [...(message.entities ?? []), ...(message.caption_entities ?? [])];
  if (entities.some((e) => e.type === "url" || e.type === "text_link")) return true;
  return ANY_LINK.test(messageText(message));
}

export function isChannelForward(message: TgMessage): boolean {
  return message.forward_origin?.type === "channel" || message.forward_from_chat?.type === "channel";
}

/**
 * Why a message should be removed, or null to keep it.
 * `recentJoiner`: true when the sender joined in the last 24h, null when unknown.
 */
export function spamReason(message: TgMessage, recentJoiner: boolean | null): SpamReason | null {
  const text = messageText(message);
  if (INVITE_LINK.test(text)) return "invite_link";
  const entities = [...(message.entities ?? []), ...(message.caption_entities ?? [])];
  if (entities.some((e) => e.type === "text_link" && e.url && INVITE_LINK.test(e.url))) return "invite_link";
  if (SPAM_PHRASES.some((re) => re.test(text))) return "spam_phrase";
  if (recentJoiner) {
    if (isChannelForward(message)) return "new_member_forward";
    if (hasLink(message)) return "new_member_link";
  }
  return null;
}
