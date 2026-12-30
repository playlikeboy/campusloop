import { PUBLIC_PROFILE_COLUMNS } from "@/server/social/profile-columns";
import { desc, eq, sql } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArticleRowsSkeleton } from "@/features/articles/components/article-rows-skeleton";
import { BoardPage } from "@/features/shell/components/board-page";
import { getDb } from "@/server/db";
import { articles, userProfiles } from "@/server/db/schema";
import { getCategoryMeta } from "@/config/articles";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { categoryCounts, indexableArticleWhere } from "@/server/articles/hub-queries";
import { categoryPagePath } from "@/lib/articles/seo";
import { absoluteUrl, breadcrumbJsonLd, buildMetadata, SITE_URL } from "@/lib/seo";
import { JsonLd } from "@/lib/seo/json-ld-script";
import { getViewerInstitutionId, VIEWER_INSTITUTION_SLUG } from "@/server/auth/viewer";
import { ArticlesHubClient } from "@/features/articles/components/articles-hub-client";

export const metadata: Metadata = buildMetadata({
  title: "Student articles",
  description:
    "Read and write placement stories, interview experiences, study guides and campus stories from colleges in India and beyond.",
  path: "/articles",
  image: { url: "/og-articles.png", width: 1200, height: 630, alt: "CampusLoop Articles" },
  keywords: [
    "student articles",
    "placement experiences",
    "interview experiences",
    "engineering guides",
    "college stories",
  ],
});

export default async function ArticlesPage() {
  const db = getDb();
  const user = await hexclaveServerApp.getUser();

  let currentProfile = null;
  if (user) {
    currentProfile = await db.query.userProfiles.findFirst({
      where: eq(userProfiles.userId, user.id),
      with: { institution: true },
    });
  }

  let initialArticles: any[] = [];
  const topics = await categoryCounts(indexableArticleWhere()).catch(() => []);

  try {
    const viewerId = await getViewerInstitutionId().catch(() => VIEWER_INSTITUTION_SLUG);
    const verifiedTierSql = sql`CASE 
      WHEN ${articles.institutionId} IS NOT NULL 
       AND ${articles.institutionId} != ${viewerId} 
       AND ${articles.institutionId} != ${VIEWER_INSTITUTION_SLUG} 
      THEN 1 
      ELSE 0 
    END`;

    initialArticles = await db.query.articles.findMany({
      where: eq(articles.status, "PUBLISHED"),
      orderBy: [sql`${verifiedTierSql} DESC`, desc(articles.publishedAt)],
      limit: 12,
      columns: { content: false },
      with: {
        author: {
          columns: PUBLIC_PROFILE_COLUMNS,
          with: { institution: true },
        },
        institution: true,
      },
    });
  } catch (err) {
    console.error("Failed to load initial server articles:", err);
  }

  const listJsonLd = {
    "@type": "CollectionPage",
    name: "CampusLoop student articles",
    url: absoluteUrl("/articles"),
    description:
      "Articles written by college students: placements, interviews, study guides and campus life.",
    publisher: { "@id": `${SITE_URL}/#organization` },
    mainEntity: {
      "@type": "ItemList",
      itemListElement: initialArticles.map((art, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        url: absoluteUrl(`/articles/${art.slug}`),
        name: art.title,
      })),
    },
  };

  return (
    <>
      <JsonLd data={[breadcrumbJsonLd([{ name: "Articles", path: "/articles" }]), listJsonLd]} />
      <Suspense
        fallback={
          <BoardPage
            title="Articles"
            description="Placement stories, study guides and campus life, written by students."
            className="max-w-5xl"
          >
            <ArticleRowsSkeleton />
          </BoardPage>
        }
      >
        <ArticlesHubClient initialArticles={initialArticles} initialProfile={currentProfile} />
      </Suspense>
      {topics.length > 0 && (
        <nav aria-labelledby="browse-topics" className="mx-auto max-w-5xl space-y-3 pt-4 pb-32 sm:px-1">
          <h2 id="browse-topics" className="text-xl text-fg">
            Browse articles by topic
          </h2>
          <ul className="flex flex-wrap gap-2">
            {topics.map((t) => {
              const meta = getCategoryMeta(t.category);
              return (
                <li key={t.category}>
                  <Link
                    href={categoryPagePath(meta.slug)}
                    className="inline-flex h-11 items-center gap-2 rounded-full bg-surface px-4 text-sm font-medium text-fg-muted transition-ui hover:bg-surface-muted hover:text-fg"
                  >
                    {meta.label}
                    <span className="text-xs tabular-nums">{t.n}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </>
  );
}
