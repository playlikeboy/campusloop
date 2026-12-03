import { and, desc, eq } from "drizzle-orm";
import { ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { askMessages, posts, reports, userProfiles } from "@/db/schema";
import { privateMetadata } from "@/lib/seo";
import { AdminPageHeader } from "../_components/admin-page-header";
import { resolveAdminSession } from "../_lib/guard";
import { AskReports } from "./ask-reports";
import { ReportsTable } from "./reports-table";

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
        icon={ShieldAlert}
        description="Reports from students about posts, comments and people."
        badge={<Badge variant="danger">{openReports.length + askReports.length} open</Badge>}
      />

      <AskReports rows={askReports} />
      <ReportsTable initialReports={openReports} />
    </div>
  );
}
