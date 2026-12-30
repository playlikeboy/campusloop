import { and, count, desc, eq, gte, inArray, ne, type SQL, sql } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import type { CollegeItem } from "@/features/colleges/components/college-hub-row";
import { getDb } from "@/server/db";
import { institutions } from "@/server/db/schema";
import { HOME_COUNTRY_CODE } from "@/lib/country";
import { VIEWER_INSTITUTION_SLUG } from "@/server/auth/viewer";

import { collegePopularityOrder } from "./search";

import { COLLEGES_PAGE_SIZE, STATE_PAGE_MIN_COLLEGES, STATE_PAGES_MIN_COUNTRY } from "@/lib/colleges/directory-shared";

export {
  COLLEGE_DIRECTORY_STATES,
  COLLEGES_PAGE_SIZE,
  collegesHref,
  directoryPlace,
  STATE_PAGE_MIN_COLLEGES,
} from "@/lib/colleges/directory-shared";

export interface CollegeDirectoryPage {
  colleges: CollegeItem[];
  page: number;
  total: number;
  totalPages: number;
}

/**
 * Same ordering and viewer-hub exclusion as GET /api/colleges, read directly
 * from the database so the directory page can ship college links in its HTML.
 * Cached for 10 minutes per (page, state, country); invalidate with revalidateTag("colleges").
 */
export async function getCollegeDirectoryPage(params: {
  page?: number;
  state?: string | null;
  /** ISO alpha-2 code, or "INTL" for every country except India. */
  country?: string | null;
}): Promise<CollegeDirectoryPage> {
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const state = params.state && params.state !== "ALL" ? params.state : null;
  const rawCountry = (params.country ?? "").trim().toUpperCase();
  const country = rawCountry === "INTL" || /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : null;
  return cachedDirectoryPage(page, state, country);
}

// unstable_cache adds the (page, state) arguments to the cache key. The result
// holds only strings, numbers and nulls (no Date columns), so it survives the
// JSON round trip unchanged.
const cachedDirectoryPage = unstable_cache(loadDirectoryPage, ["college-directory-page-v2"], {
  revalidate: 600,
  tags: ["colleges"],
});

async function loadDirectoryPage(
  page: number,
  state: string | null,
  country: string | null = null
): Promise<CollegeDirectoryPage> {
  const db = getDb();
  const offset = (page - 1) * COLLEGES_PAGE_SIZE;

  const conditions: SQL[] = [ne(institutions.slug, VIEWER_INSTITUTION_SLUG)];
  if (state) conditions.push(eq(institutions.state, state));
  if (country === "INTL") conditions.push(ne(institutions.countryCode, "IN"));
  else if (country) conditions.push(eq(institutions.countryCode, country));
  const where = and(...conditions);

  const [[countResult], rows] = await Promise.all([
    db.select({ total: count() }).from(institutions).where(where),
    db.query.institutions.findMany({
      columns: {
        id: true,
        slug: true,
        name: true,
        state: true,
        district: true,
        website: true,
        yearOfEstablishment: true,
        aisheCode: true,
        logoUrl: true,
        bannerUrl: true,
        nirfRank: true,
        description: true,
        websiteDomain: true,
        country: true,
        countryCode: true,
      },
      where,
      // Best-known colleges first (Wikidata sitelinks + NIRF boost).
      orderBy: collegePopularityOrder(),
      limit: COLLEGES_PAGE_SIZE,
      offset,
    }),
  ]);

  const total = Number(countResult?.total ?? 0);
  return {
    colleges: rows.map((row) => ({ ...row, postCount: 0 })),
    page,
    total,
    totalPages: Math.ceil(total / COLLEGES_PAGE_SIZE) || 1,
  };
}

/** A state abroad with enough listed colleges for its own page. */
export interface DirectoryState {
  /** ISO alpha-2 code. */
  country: string;
  state: string;
  colleges: number;
}

/**
 * Every state page abroad, largest state first within each country. India is
 * left out: its states are linked without a country (COLLEGE_DIRECTORY_STATES).
 * One grouped query, cached for an hour. A country joins the list by itself once
 * its colleges have states. Throws when the database is down, so callers can
 * tell "no states" from "not known".
 */
export const listStatePages = unstable_cache(loadStatePages, ["college-directory-state-pages-v1"], {
  revalidate: 3600,
  tags: ["colleges"],
});

async function loadStatePages(): Promise<DirectoryState[]> {
  const db = getDb();
  const listed = ne(institutions.slug, VIEWER_INSTITUTION_SLUG);
  const colleges = count();
  const largeCountries = db
    .select({ code: institutions.countryCode })
    .from(institutions)
    .where(and(listed, ne(institutions.countryCode, HOME_COUNTRY_CODE)))
    .groupBy(institutions.countryCode)
    .having(gte(count(), STATE_PAGES_MIN_COUNTRY));

  const rows = await db
    .select({ country: institutions.countryCode, state: institutions.state, colleges })
    .from(institutions)
    .where(
      and(
        listed,
        inArray(institutions.countryCode, largeCountries),
        // The import saved some missing states as the word "null".
        sql`lower(trim(${institutions.state})) not in ('', 'null')`
      )
    )
    .groupBy(institutions.countryCode, institutions.state)
    .having(gte(count(), STATE_PAGE_MIN_COLLEGES))
    .orderBy(institutions.countryCode, desc(colleges), institutions.state);

  return rows.flatMap((row) =>
    row.state ? [{ country: row.country, state: row.state, colleges: Number(row.colleges) }] : []
  );
}
