import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { withSitemapCache } from "@/server/seo/sitemap-cache-headers";
import { getDb } from "@/server/db";
import { comments, externalPosts, posts } from "@/server/db/schema";
import { INDEXABLE_COMMENT_MIN_CHARS } from "@/server/seo/public-comments";
import { indexablePostsWhere } from "@/server/seo/public-posts";
import { sitemapFromQuery } from "@/server/seo/sitemap";

export const dynamic = "force-dynamic";

const SITEMAP_URL_CAP = 50_000;

/**
 * Comment permalink pages: long, named comments on posts that are themselves in
 * /sitemaps/posts.xml. Same rule as `isCommentIndexable` on the comment page.
 */
export async function GET() {
  return withSitemapCache(
    await sitemapFromQuery("comments", [], async () => {
      const list = await getDb()
        .select({ id: comments.id, postId: comments.postId, updatedAt: comments.updatedAt, createdAt: comments.createdAt })
        .from(comments)
        .innerJoin(posts, eq(posts.id, comments.postId))
        .leftJoin(externalPosts, eq(externalPosts.postId, posts.id))
        .where(
          and(
            eq(comments.status, "PUBLISHED"),
            eq(comments.isAnonymous, false),
            sql`char_length(btrim(${comments.body})) >= ${INDEXABLE_COMMENT_MIN_CHARS}`,
            isNull(posts.communityId),
            indexablePostsWhere()
          )
        )
        .orderBy(desc(comments.createdAt))
        .limit(SITEMAP_URL_CAP);
      return list.map((item) => ({
        path: `/post/${item.postId}/comment/${item.id}`,
        lastmod: item.updatedAt ?? item.createdAt,
        changefreq: "monthly" as const,
        priority: 0.4,
      }));
    })
  );
}
