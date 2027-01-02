import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { articles, userProfiles } from "@/server/db/schema";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { privateMetadata } from "@/lib/seo";
import { ArticleDashboardClient } from "@/features/articles/components/article-dashboard-client";

export const metadata: Metadata = privateMetadata("My articles");

export default async function ArticleDashboardPage() {
  const user = await hexclaveServerApp.getUser();
  if (!user) {
    redirect("/sign-in?returnTo=/articles/dashboard");
  }

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });

  if (!profile) {
    redirect("/onboarding");
  }

  const userArticles = await db.query.articles.findMany({
    where: eq(articles.authorId, profile.id),
    orderBy: [desc(articles.updatedAt)],
  });

  const published = userArticles.filter((a) => a.status === "PUBLISHED");
  const drafts = userArticles.filter((a) => a.status === "DRAFT");
  const archived = userArticles.filter((a) => a.status === "ARCHIVED");

  const totalViews = published.reduce((sum, a) => sum + (a.viewsCount || 0), 0);
  const totalUpvotes = published.reduce((sum, a) => sum + (a.upvotesCount || 0), 0);

  return (
    <ArticleDashboardClient
      publishedArticles={published as any}
      draftArticles={drafts as any}
      archivedArticles={archived as any}
      stats={{
        totalViews,
        totalUpvotes,
        publishedCount: published.length,
        draftsCount: drafts.length,
        archivedCount: archived.length,
      }}
    />
  );
}
