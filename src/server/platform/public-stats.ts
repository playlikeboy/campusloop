import "server-only";

import { and, count, countDistinct, desc, eq, ne, notLike, sql } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { getDb } from "@/server/db";
import { academicResources, institutions, userProfiles } from "@/server/db/schema";
import { normalizeCountryCode } from "@/lib/country";
import { VIEWER_INSTITUTION_SLUG } from "@/server/auth/viewer";

/** A country and how many of its colleges are in the directory. */
export type CountryCount = { code: string; colleges: number };

export type PublicStats = {
  /** Verified, non-seeded student accounts, or null below the publish threshold. */
  students: number | null;
  /** Non-seeded academic resources, or null below the publish threshold. */
  resources: number | null;
  /** Colleges with at least one verified non-seeded member, or null below threshold. */
  activeColleges: number | null;
  /** Colleges in the directory (always shown). */
  directoryColleges: number;
  /** Countries those colleges are in. */
  directoryCountries: number;
  /** Countries with the most colleges in the directory, largest first. */
  topCountries: CountryCount[];
};

const SEED_ID_PREFIX = "seed_202609_%";
const THRESHOLDS = { students: 1000, resources: 1000, activeColleges: 25 } as const;
const REVALIDATE_SECONDS = 60 * 60;
const TOP_COUNTRIES = 28;

function aboveThreshold(value: number, min: number): number | null {
  return value >= min ? value : null;
}

const viewerHubId = sql<string>`(select ${institutions.id} from ${institutions} where ${institutions.slug} = ${VIEWER_INSTITUTION_SLUG} limit 1)`;

/** Real students only: verified, active, not seeded, not a Campus Preview account. */
const realStudent = and(
  eq(userProfiles.isCollegeVerified, true),
  eq(userProfiles.isAi, false),
  eq(userProfiles.isSeeded, false),
  eq(userProfiles.status, "ACTIVE"),
  notLike(userProfiles.id, SEED_ID_PREFIX),
  sql`${userProfiles.institutionId} is distinct from ${viewerHubId}`
);

async function countDirectoryColleges(): Promise<{ colleges: number; countries: number }> {
  try {
    const db = getDb();
    const [row] = await db
      .select({ value: count(), countries: countDistinct(institutions.countryCode) })
      .from(institutions)
      .where(ne(institutions.slug, VIEWER_INSTITUTION_SLUG));
    return { colleges: Number(row?.value ?? 0), countries: Number(row?.countries ?? 0) };
  } catch {
    return { colleges: 0, countries: 0 };
  }
}

async function listTopCountries(): Promise<CountryCount[]> {
  try {
    const colleges = count();
    const rows = await getDb()
      .select({ code: institutions.countryCode, colleges })
      .from(institutions)
      .where(ne(institutions.slug, VIEWER_INSTITUTION_SLUG))
      .groupBy(institutions.countryCode)
      .orderBy(desc(colleges), institutions.countryCode)
      .limit(TOP_COUNTRIES);
    return rows.flatMap((row) => {
      const code = normalizeCountryCode(row.code);
      return code ? [{ code, colleges: Number(row.colleges) }] : [];
    });
  } catch (error) {
    console.error("listTopCountries failed:", error);
    return [];
  }
}

async function computePublicStats(): Promise<PublicStats> {
  // These two never reject, so they can run alongside the others.
  const directoryCollegesPromise = countDirectoryColleges();
  const topCountriesPromise = listTopCountries();
  try {
    const db = getDb();

    const [directory, [studentRow], [resourceRow]] = await Promise.all([
      directoryCollegesPromise,
      db
        .select({ students: count(), colleges: countDistinct(userProfiles.institutionId) })
        .from(userProfiles)
        .where(realStudent),
      db
        .select({ value: count() })
        .from(academicResources)
        .innerJoin(userProfiles, eq(academicResources.uploaderId, userProfiles.id))
        .where(
          and(
            notLike(academicResources.id, SEED_ID_PREFIX),
            eq(userProfiles.isAi, false),
            eq(userProfiles.isSeeded, false),
            notLike(userProfiles.id, SEED_ID_PREFIX)
          )
        ),
    ]);

    return {
      students: aboveThreshold(Number(studentRow?.students ?? 0), THRESHOLDS.students),
      resources: aboveThreshold(Number(resourceRow?.value ?? 0), THRESHOLDS.resources),
      activeColleges: aboveThreshold(Number(studentRow?.colleges ?? 0), THRESHOLDS.activeColleges),
      directoryColleges: directory.colleges,
      directoryCountries: directory.countries,
      topCountries: await topCountriesPromise,
    };
  } catch (error) {
    console.error("getPublicStats failed:", error);
    return {
      students: null,
      resources: null,
      activeColleges: null,
      directoryColleges: (await directoryCollegesPromise).colleges,
      directoryCountries: (await directoryCollegesPromise).countries,
      topCountries: await topCountriesPromise,
    };
  }
}

const cachedPublicStats = unstable_cache(computePublicStats, ["public-stats-v3"], {
  revalidate: REVALIDATE_SECONDS,
  tags: ["public-stats"],
});

/**
 * Public marketing counts. Never throws; a live number is returned only when it
 * clears the publish threshold, so callers render copy without numbers on null.
 */
export async function getPublicStats(): Promise<PublicStats> {
  try {
    return await cachedPublicStats();
  } catch {
    return {
      students: null,
      resources: null,
      activeColleges: null,
      directoryColleges: 0,
      directoryCountries: 0,
      topCountries: [],
    };
  }
}
