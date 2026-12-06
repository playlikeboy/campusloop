import { and, count, eq, ne, type SQL, sql } from "drizzle-orm";
import { Plus, School } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { institutions } from "@/db/schema";
import { collegeSearch } from "@/lib/colleges/search";
import { countryFlag, countryName } from "@/lib/country";
import { fieldClassName } from "@/components/ui/input";
import { privateMetadata } from "@/lib/seo";
import { AdminPageHeader } from "../_components/admin-page-header";
import { getAdminDb } from "../_lib/guard";
import { CollegesTable } from "./colleges-table";

export const dynamic = "force-dynamic";

export const metadata: Metadata = privateMetadata("Colleges");

/** Rows sent to the table. The directory has ~35k colleges, so the server filters first. */
const ADMIN_COLLEGE_LIMIT = 500;

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function CollegesAdminPage({ searchParams }: { searchParams: Search }) {
  // Guard in the page too: a soft navigation can render this segment without re-running the layout.
  const db = await getAdminDb();
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const q = (one(sp.q) ?? "").trim().slice(0, 120);
  const rawCountry = (one(sp.country) ?? "").trim().toUpperCase();
  const country = rawCountry === "INTL" || /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : "";

  const search = collegeSearch(q);
  const conditions: SQL[] = [];
  if (search.where) conditions.push(search.where);
  if (country === "INTL") conditions.push(ne(institutions.countryCode, "IN"));
  else if (country) conditions.push(eq(institutions.countryCode, country));
  const where = conditions.length ? and(...conditions) : undefined;

  // Only the columns the table and edit modal read: extra_data, AISHE code and
  // source metadata made the payload ~2.5 MB for ~1,450 colleges.
  const [[totalRow], countries, colleges] = await Promise.all([
    db.select({ total: count() }).from(institutions).where(where),
    db
      .select({ code: institutions.countryCode, n: count() })
      .from(institutions)
      .groupBy(institutions.countryCode)
      .orderBy(sql`count(*) desc`),
    db.query.institutions.findMany({
    where,
    orderBy: search.orderBy,
    limit: ADMIN_COLLEGE_LIMIT,
    columns: {
      id: true,
      name: true,
      slug: true,
      district: true,
      state: true,
      country: true,
      countryCode: true,
      popularity: true,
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
    }),
  ]);
  const total = Number(totalRow?.total ?? 0);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Colleges"
        icon={School}
        description="Add, edit and verify colleges and the student email domains they use."
        badge={<Badge variant="neutral">{total.toLocaleString()} colleges</Badge>}
        actions={
          <Link href="/admin/colleges/new" className={buttonVariants({ variant: "primary", size: "sm" })}>
            <Plus className="size-3.5" />
            <span>Add college</span>
          </Link>
        }
      />

      <form method="get" className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-[14rem] flex-1 flex-col gap-1 text-xs text-fg-muted">
          Find colleges
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Name, city, state, country or domain"
            className={fieldClassName}
            autoComplete="off"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-fg-muted">
          Country
          <select name="country" defaultValue={country} className={fieldClassName}>
            <option value="">All countries</option>
            <option value="IN">{countryFlag("IN")} India</option>
            <option value="INTL">Outside India</option>
            {countries
              .filter((c) => c.code !== "IN")
              .map((c) => (
                <option key={c.code} value={c.code}>
                  {countryFlag(c.code)} {countryName(c.code)} ({c.n})
                </option>
              ))}
          </select>
        </label>
        <button type="submit" className={buttonVariants({ variant: "outline", size: "md" })}>
          Search
        </button>
      </form>
      {total > colleges.length ? (
        <p className="text-sm text-fg-muted">
          Showing the {colleges.length} best-known of {total.toLocaleString()} matches. Search to narrow it down.
        </p>
      ) : null}

      <div className="overflow-hidden rounded-lg border border-border bg-surface ">
        <CollegesTable initialColleges={colleges} />
      </div>
    </div>
  );
}
