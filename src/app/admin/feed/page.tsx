import type { Metadata } from "next";
import { privateMetadata } from "@/lib/seo";
import { AdminPageHeader } from "@/features/admin/components/admin-page-header";
import { resolveAdminSession } from "@/server/admin/guard";
import { FeedBoostsClient } from "@/features/admin/components/feed/feed-boosts-client";

export const metadata: Metadata = privateMetadata("Feed boosts");

export const dynamic = "force-dynamic";

export default async function AdminFeedPage() {
  await resolveAdminSession();

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Feed boosts"
        description="Pin or boost a post or a student in the feed."
      />

      <FeedBoostsClient />
    </div>
  );
}
