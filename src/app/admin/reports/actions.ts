"use server";

import { and, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { askMessages, comments, moderationActions, posts, reports } from "@/server/db/schema";

import type { Db } from "@/app/admin/_lib/db-context";
import { getAdminDb, requireAdminProfile } from "@/app/admin/_lib/guard";

type ReportStatus = "OPEN" | "REVIEWING" | "RESOLVED" | "REJECTED";

async function resolveReportsForPost(db: Db, postId: string, status: ReportStatus) {
  await db
    .update(reports)
    .set({ status })
    .where(and(eq(reports.targetId, postId), eq(reports.targetType, "POST")));
}

/** A post its author deleted while the report was open stays deleted. */
const stillPosted = (postId: string) => and(eq(posts.id, postId), ne(posts.status, "DELETED"));

export async function keepPost(postId: string) {
  const db = await getAdminDb();

  await db.update(posts).set({ status: "PUBLISHED" }).where(stillPosted(postId));
  await resolveReportsForPost(db, postId, "RESOLVED");
  await logAction(db, "REPORT_KEEP_POST", postId);
  revalidatePath("/admin/reports");
}

export async function deletePost(postId: string) {
  const db = await getAdminDb();

  await db.update(posts).set({ status: "DELETED" }).where(eq(posts.id, postId));
  await resolveReportsForPost(db, postId, "RESOLVED");
  await logAction(db, "REPORT_DELETE_POST", postId);
  revalidatePath("/admin/reports");
}

export async function hidePost(postId: string) {
  const db = await getAdminDb();

  await db.update(posts).set({ status: "HIDDEN" }).where(stillPosted(postId));
  await resolveReportsForPost(db, postId, "REVIEWING");
  await logAction(db, "REPORT_HIDE_POST", postId);
  revalidatePath("/admin/reports");
}

export async function dismissReport(reportId: string, targetType: "POST" | "COMMENT" = "POST") {
  const db = await getAdminDb();
  await db.update(reports).set({ status: "REJECTED" }).where(eq(reports.id, reportId));
  await logAction(db, "REPORT_DISMISS", reportId, targetType);
  revalidatePath("/admin/reports");
}

/** One decision on a reported comment: its new status, and what happens to its reports. */
async function decideComment(
  commentId: string,
  commentStatus: "PUBLISHED" | "HIDDEN" | "DELETED",
  reportStatus: ReportStatus,
  action: string
) {
  const db = await getAdminDb();
  // A comment its author deleted while the report was open stays deleted.
  await db
    .update(comments)
    .set({ status: commentStatus })
    .where(and(eq(comments.id, commentId), ne(comments.status, "DELETED")));
  await db
    .update(reports)
    .set({ status: reportStatus })
    .where(and(eq(reports.targetId, commentId), eq(reports.targetType, "COMMENT")));
  await logAction(db, action, commentId, "COMMENT");
  revalidatePath("/admin/reports");
}

export async function keepReportedComment(commentId: string) {
  await decideComment(commentId, "PUBLISHED", "RESOLVED", "REPORT_KEEP_COMMENT");
}

export async function hideReportedComment(commentId: string) {
  await decideComment(commentId, "HIDDEN", "REVIEWING", "REPORT_HIDE_COMMENT");
}

export async function deleteReportedComment(commentId: string) {
  await decideComment(commentId, "DELETED", "RESOLVED", "REPORT_DELETE_COMMENT");
}

async function logAction(db: Db, action: string, targetId: string, targetType: "POST" | "COMMENT" = "POST") {
  try {
    const { profile } = await requireAdminProfile();
    await db.insert(moderationActions).values({
      moderatorId: profile.id,
      targetType,
      targetId,
      action,
      reason: "Report review action",
    });
  } catch {
    // Legacy passkey session has no profile — skip audit row.
  }
}

/** Reported anonymous ask message: keep it hidden and close the report. */
export async function keepAskMessageHidden(messageId: string) {
  const db = await getAdminDb();
  await db.update(askMessages).set({ status: "HIDDEN" }).where(eq(askMessages.id, messageId));
  await db
    .update(reports)
    .set({ status: "RESOLVED" })
    .where(and(eq(reports.targetId, messageId), eq(reports.targetType, "ASK_MESSAGE")));
  await logAskAction(db, "REPORT_HIDE_ASK_MESSAGE", messageId);
  revalidatePath("/admin/reports");
}

/** Reported anonymous ask message that breaks no rule: back to the owner's inbox. */
export async function restoreAskMessage(messageId: string) {
  const db = await getAdminDb();
  await db.update(askMessages).set({ status: "RECEIVED" }).where(eq(askMessages.id, messageId));
  await db
    .update(reports)
    .set({ status: "REJECTED" })
    .where(and(eq(reports.targetId, messageId), eq(reports.targetType, "ASK_MESSAGE")));
  await logAskAction(db, "REPORT_RESTORE_ASK_MESSAGE", messageId);
  revalidatePath("/admin/reports");
}

async function logAskAction(db: Db, action: string, targetId: string) {
  try {
    const { profile } = await requireAdminProfile();
    await db.insert(moderationActions).values({
      moderatorId: profile.id,
      targetType: "ASK_MESSAGE",
      targetId,
      action,
      reason: "Report review action",
    });
  } catch {
    // Legacy passkey session has no profile — skip audit row.
  }
}
