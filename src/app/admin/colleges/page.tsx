import { desc } from "drizzle-orm";
import { Plus, School } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { institutions } from "@/db/schema";
import { privateMetadata } from "@/lib/seo";
import { AdminPageHeader } from "../_components/admin-page-header";
import { getAdminDb } from "../_lib/guard";
import { CollegesTable } from "./colleges-table";

export const dynamic = "force-dynamic";

export const metadata: Metadata = privateMetadata("Colleges");

export default async function CollegesAdminPage() {
  // Guard in the page too: a soft navigation can render this segment without re-running the layout.
  const db = await getAdminDb();
  // Only the columns the table and edit modal read: extra_data, AISHE code and
  // source metadata made the payload ~2.5 MB for ~1,450 colleges.
  const colleges = await db.query.institutions.findMany({
    orderBy: [desc(institutions.createdAt)],
    columns: {
      id: true,
      name: true,
      slug: true,
      district: true,
      state: true,
      country: true,
      website: true,
      yearOfEstablishment: true,
      logoUrl: true,
      bannerUrl: true,
      nirfRank: true,
      description: true,
    },
    with: {
      domains: { columns: { id: true, domain: true } },
    },
  });

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Colleges"
        icon={School}
        description="Add, edit and verify colleges and the student email domains they use."
        badge={<Badge variant="neutral">{colleges.length} colleges</Badge>}
        actions={
          <Link href="/admin/colleges/new" className={buttonVariants({ variant: "primary", size: "sm" })}>
            <Plus className="size-3.5" />
            <span>Add college</span>
          </Link>
        }
      />

      <div className="overflow-hidden rounded-lg border border-border bg-surface ">
        <CollegesTable initialColleges={colleges} />
      </div>
    </div>
  );
}
