import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { comments, conversationParticipants, conversations, messages, reports } from "@/db/schema";
import { runInBackground } from "@/lib/background";
import { notifyNewMessage } from "@/lib/chat-notifications";
import { cleanNotificationSnippet, createNotification } from "@/lib/notifications";
import { bumpPostStat } from "@/lib/recommendations/engagement-stats";

/**
 * How Loopy's words reach the app: a DM in its own direct chat, a comment on
 * a post, or a report in the moderators' queue. Same tables and notifications
 * a member's action would use, so the AI badge shows wherever they render.
 */

/** The existing direct chat between Loopy and a member, or a new one. */
export async function ensureDirectConversation(buddyId: string, memberId: string): Promise<string> {
  const db = getDb();
  const mine = await db
    .select({ conversationId: conversationParticipants.conversationId })
    .from(conversationParticipants)
    .innerJoin(conversations, eq(conversations.id, conversationParticipants.conversationId))
    .where(and(eq(conversationParticipants.userId, buddyId), eq(conversations.type, "DIRECT")));
  const ids = mine.map((r) => r.conversationId);
  if (ids.length) {
    const shared = await db.query.conversationParticipants.findFirst({
      where: and(eq(conversationParticipants.userId, memberId), inArray(conversationParticipants.conversationId, ids)),
      columns: { conversationId: true },
    });
    if (shared) return shared.conversationId;
  }
  const [conv] = await db.insert(conversations).values({ type: "DIRECT" }).returning({ id: conversations.id });
  await db.insert(conversationParticipants).values([
    { conversationId: conv.id, userId: buddyId },
    { conversationId: conv.id, userId: memberId },
  ]);
  return conv.id;
}

export async function sendBuddyMessage(conversationId: string, buddyId: string, body: string): Promise<string> {
  const db = getDb();
  const [msg] = await db
    .insert(messages)
    .values({ conversationId, senderId: buddyId, body })
    .returning({ id: messages.id });
  await db.update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, conversationId));
  runInBackground(notifyNewMessage({ conversationId, senderId: buddyId, body }), "ai buddy message notification");
  return msg.id;
}

export async function postBuddyComment({
  postId,
  postAuthorId,
  buddyId,
  body,
}: {
  postId: string;
  postAuthorId: string | null;
  buddyId: string;
  body: string;
}): Promise<string> {
  const db = getDb();
  const [comment] = await db
    .insert(comments)
    .values({
      postId,
      authorId: buddyId,
      body,
      isAnonymous: false,
      status: "PUBLISHED",
      likesCount: 0,
      repliesCount: 0,
      isPinned: false,
    })
    .returning({ id: comments.id });
  bumpPostStat(postId, "comments");
  if (postAuthorId) {
    await createNotification({
      userId: postAuthorId,
      type: "COMMENT",
      actorId: buddyId,
      referenceId: postId,
      previewText: cleanNotificationSnippet(body),
    }).catch((error) => console.warn("[ai-buddy] comment notification failed:", error));
  }
  return comment.id;
}

/** Puts a post in the moderators' queue (/admin/reports) with Loopy as reporter. No text is copied. */
export async function flagPostForModerators(postId: string, buddyId: string, reason: string): Promise<void> {
  const db = getDb();
  const existing = await db.query.reports.findFirst({
    where: and(eq(reports.targetType, "POST"), eq(reports.targetId, postId), eq(reports.reporterId, buddyId)),
    columns: { id: true },
  });
  if (existing) return;
  await db.insert(reports).values({
    reporterId: buddyId,
    targetType: "POST",
    targetId: postId,
    reason,
    details: "Auto-flagged by Loopy (AI buddy). Loopy did not comment publicly.",
  });
}

/** Number of comments on a post by anyone other than its author and Loopy. */
export async function otherCommentCount(postId: string): Promise<number> {
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(comments)
    .where(and(eq(comments.postId, postId), sql`${comments.status} <> 'DELETED'`));
  return row?.n ?? 0;
}
