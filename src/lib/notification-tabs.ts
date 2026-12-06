/**
 * Notification list tabs and cursors. Pure module (no DB) so the rules are
 * unit-tested in notification-tabs.test.ts.
 */

/**
 * Stored types shown under each tab. Anonymous twins (ANON_*) sit with their
 * base type, so an anonymous reply still appears under Replies.
 */
const TAB_TYPES: Record<string, string[]> = {
  mentions: ["MENTION", "ANON_MENTION"],
  replies: ["COMMENT", "ANON_COMMENT", "ARTICLE_COMMENT", "REPLY", "ANON_REPLY", "STORY_REPLY", "COURSE_ANSWER"],
  reactions: ["LIKE", "REPOST", "ANON_REPOST", "STORY_LIKE"],
  crushes: ["CRUSH_ALERT", "MATCH"],
  messages: ["MESSAGE"],
  posts: ["NEW_POST"],
};

/** Types for a tab, or null for tabs that do not filter by type ("all", "verified"). */
export function notificationTabTypes(tab: string | null | undefined): string[] | null {
  return (tab && TAB_TYPES[tab]) || null;
}

/**
 * Types whose actor is hidden from the recipient. The "verified" tab leaves
 * them out, otherwise it would reveal that an anonymous actor is verified.
 */
export const ACTOR_HIDDEN_TYPES = ["CRUSH_ALERT", "ANON_COMMENT", "ANON_REPLY", "ANON_MENTION", "ANON_REPOST"];

export type NotificationCursor = { createdAt: Date; id: string };

/** Opaque cursor for the last row of a page: "<ISO time>_<id>". */
export function encodeNotificationCursor(row: { createdAt: Date | string; id: string }): string {
  return `${new Date(row.createdAt).toISOString()}_${row.id}`;
}

export function decodeNotificationCursor(raw: string | null | undefined): NotificationCursor | null {
  if (!raw) return null;
  const split = raw.indexOf("_");
  if (split <= 0) return null;
  const createdAt = new Date(raw.slice(0, split));
  const id = raw.slice(split + 1);
  if (!Number.isFinite(createdAt.getTime()) || !id || id.length > 100) return null;
  return { createdAt, id };
}

export function parseNotificationLimit(raw: string | null | undefined, fallback = 60, max = 100): number {
  const n = raw ? Number(raw) : Number.NaN;
  return Number.isFinite(n) ? Math.min(Math.max(Math.floor(n), 1), max) : fallback;
}
