import { and, desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { Badge } from "@/ui/badge";
import { askMessages, comments, posts, reports, userProfiles } from "@/server/db/schema";
import { privateMetadata } from "@/lib/seo";
import { AdminPageHeader } from "@/features/admin/components/admin-page-header";
import { resolveAdminSession } from "@/server/admin/guard";
import { AskReports } from "@/features/admin/components/reports/ask-reports";
import { CommentReports } from "@/features/admin/components/reports/comment-reports";
import { ReportsTable } from "@/features/admin/components/reports/reports-table";

export const metadata: Metadata = privateMetadata("Reports");

export const dynamic = "force-dynamic";

export default async function AdminReportsPage() {
  const { db } = await resolveAdminSession();

  const openReports = await db
    .select({
      id: reports.id,
      reason: reports.reason,
      details: reports.details,
      createdAt: reports.createdAt,
      postId: posts.id,
      postBody: posts.body,
      postPseudonym: posts.pseudonym,
      authorDisplayName: userProfiles.displayName,
      authorUsername: userProfiles.username,
    })
    .from(reports)
    .innerJoin(posts, eq(reports.targetId, posts.id))
    .leftJoin(userProfiles, eq(posts.authorId, userProfiles.id))
    .where(and(eq(reports.status, "OPEN"), eq(reports.targetType, "POST")))
    .orderBy(desc(reports.createdAt));

  const commentReports = await db
    .select({
      id: reports.id,
      reason: reports.reason,
      details: reports.details,
      createdAt: reports.createdAt,
      commentId: comments.id,
      postId: comments.postId,
      body: comments.body,
      status: comments.status,
      isAnonymous: comments.isAnonymous,
      pseudonym: comments.pseudonym,
      authorUsername: userProfiles.username,
    })
    .from(reports)
    .innerJoin(comments, eq(reports.targetId, comments.id))
    .leftJoin(userProfiles, eq(comments.authorId, userProfiles.id))
    .where(and(eq(reports.status, "OPEN"), eq(reports.targetType, "COMMENT")))
    .orderBy(desc(reports.createdAt));

  // Fails soft so the page still works before drizzle/manual/0019 is applied.
  const askReports = await db
    .select({
      id: reports.id,
      reason: reports.reason,
      createdAt: reports.createdAt,
      messageId: askMessages.id,
      body: askMessages.body,
      riskScore: askMessages.riskScore,
      recipientUsername: userProfiles.username,
    })
    .from(reports)
    .innerJoin(askMessages, eq(reports.targetId, askMessages.id))
    .leftJoin(userProfiles, eq(askMessages.recipientId, userProfiles.id))
    .where(and(eq(reports.status, "OPEN"), eq(reports.targetType, "ASK_MESSAGE")))
    .orderBy(desc(reports.createdAt))
    .catch(() => []);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Reports"
        description="Reports from students about posts, comments and people."
        badge={<Badge variant="danger">{openReports.length + commentReports.length + askReports.length} open</Badge>}
      />

      <AskReports rows={askReports} />
      <CommentReports rows={commentReports} />
      <ReportsTable initialReports={openReports} />
    </div>
  );
}
