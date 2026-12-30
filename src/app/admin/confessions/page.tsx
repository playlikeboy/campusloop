import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { Badge } from "@/ui/badge";
import { institutions, posts } from "@/server/db/schema";
import { privateMetadata } from "@/lib/seo";
import { AdminPageHeader } from "@/features/admin/components/admin-page-header";
import { resolveAdminSession } from "@/server/admin/guard";
import { ConfessionsTable } from "@/features/admin/components/confessions/confessions-table";

export const metadata: Metadata = privateMetadata("Confessions");

export const dynamic = "force-dynamic";

export default async function AdminConfessionsPage() {
  const { db } = await resolveAdminSession();

  const confessionRows = await db
    .select({
      id: posts.id,
      body: posts.body,
      pseudonym: posts.pseudonym,
      riskScore: posts.riskScore,
      status: posts.status,
      createdAt: posts.createdAt,
      institutionName: institutions.name,
    })
    .from(posts)
    .leftJoin(institutions, eq(posts.institutionId, institutions.id))
    .where(eq(posts.type, "CONFESSION"))
    .orderBy(desc(posts.createdAt))
    .limit(60);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Confessions"
        description="Recent anonymous confessions. Authors are hidden here."
        badge={<Badge variant="neutral">{confessionRows.length} recent</Badge>}
      />

      <ConfessionsTable initialConfessions={confessionRows as any} />
    </div>
  );
}
