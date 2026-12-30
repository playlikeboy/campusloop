import { and, desc, ne, sql } from "drizzle-orm";
import { COLLEGE_INDEX_RULE } from "@/features/colleges/lib/college-facts";
import { getDb } from "@/server/db";
import { academicResources, institutions, posts, userProfiles } from "@/server/db/schema";
import { collegesHref, listStatePages } from "@/server/colleges/directory";
import { type SitemapEntry, sitemapFromQuery } from "@/server/seo/sitemap";
import { VIEWER_INSTITUTION_SLUG } from "@/server/auth/viewer";
import { withSitemapCache } from "@/server/seo/sitemap-cache-headers";

export const dynamic = "force-dynamic";

const SITEMAP_URL_CAP = 50_000;

const STATIC: SitemapEntry[] = [{ path: "/colleges", changefreq: "daily", priority: 0.9 }];

/** State pages abroad. They are extra: without them the college pages below must still be listed. */
async function statePageEntries(): Promise<SitemapEntry[]> {
  try {
    const pages = await listStatePages();
    return pages.map(({ state, country }) => ({
      path: collegesHref({ state, country }),
      changefreq: "weekly",
      priority: 0.6,
    }));
  } catch (error) {
    console.error("[sitemap] colleges left out the state pages:", error);
    return [];
  }
}

export async function GET() {
  return withSitemapCache(
    await sitemapFromQuery(
      "colleges",
      STATIC,
      async () => {
        const statePages = await statePageEntries();
        // Only pages that pass the same rule as the page's own robots tag
        // (isCollegeIndexable). A plain select, because the subqueries refer to
        // the institutions table by name.
        const list = await getDb()
          .select({
            id: institutions.id,
            slug: institutions.slug,
            createdAt: institutions.createdAt,
            updatedAt: institutions.updatedAt,
          })
          .from(institutions)
          .where(
            and(
              // The reserved Viewer Hub is internal plumbing for personal-email
              // accounts, not a real campus: it must never be handed to Google.
              ne(institutions.slug, VIEWER_INSTITUTION_SLUG),
              sql`(
                ${institutions.nirfRank} is not null
                or char_length(trim(coalesce(${institutions.description}, ''))) >= ${COLLEGE_INDEX_RULE.minDescription}
                or (select count(*) from ${userProfiles} where ${userProfiles.institutionId} = ${institutions.id} and ${userProfiles.isSeeded} = false) >= ${COLLEGE_INDEX_RULE.minStudents}
                or (select count(*) from ${posts} where ${posts.institutionId} = ${institutions.id} and ${posts.status} = 'PUBLISHED' and ${posts.isSeeded} = false) >= ${COLLEGE_INDEX_RULE.minPosts}
                or (select count(*) from ${academicResources} where ${academicResources.institutionId} = ${institutions.id}) >= ${COLLEGE_INDEX_RULE.minNotes}
              )`
            )
          )
          .orderBy(desc(institutions.createdAt))
          .limit(SITEMAP_URL_CAP - STATIC.length - statePages.length);
        const collegePages = list.map(
          (item): SitemapEntry => ({
            path: `/college/${item.slug || item.id}`,
            lastmod: item.updatedAt ?? item.createdAt,
            changefreq: "weekly",
            priority: 0.7,
          })
        );
        return [...statePages, ...collegePages];
      },
      43200
    )
  );
}
