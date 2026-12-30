import type { Metadata } from "next";
import { privateMetadata } from "@/lib/seo";
import { AdminPageHeader } from "@/features/admin/components/admin-page-header";
import { resolveAdminSession } from "@/server/admin/guard";
import { InviteStatsTable } from "./invite-stats-table";
import { AdminLinksClient } from "@/features/admin/components/links/links-table";

export const metadata: Metadata = privateMetadata("Short links");

export const dynamic = "force-dynamic";

export default async function AdminLinksPage() {
  await resolveAdminSession();

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Short links"
        description="Create campusloop.space/s/ links and see where clicks come from."
      />

      <AdminLinksClient />

      <InviteStatsTable />
    </div>
  );
}
