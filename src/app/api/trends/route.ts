import { campusOnlyVisibleSql, communityPostVisibleSql } from "@/server/posts/post-visibility";
import { notAiAuthor } from "@/server/ai-buddy/sql";
import { PUBLIC_PROFILE_COLUMNS } from "@/server/social/profile-columns";
import { and, desc, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { posts, userProfiles } from "@/server/db/schema";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { getShowSeededPosts } from "@/server/platform/platform-config";
import { cleanSnippet, formatTimeAgo } from "@/lib/utils";
import { hidesAuthor } from "@/lib/content/confession-privacy";

export const dynamic = "force-dynamic";

export interface TrendItem {
  category: string;
  topic: string;
  postCount: number;
  formattedCount: string;
  href: string;
}

export interface NewsItem {
  id: string;
  headline: string;
  category: string;
  timeAgo: string;
  postCount: string;
  authorName?: string;
  authorAvatar?: string | null;
  href: string;
}

export async function GET(req: Request) {
  try {
    let user = null;
    try {
      user = await hexclaveServerApp.getUser();
    } catch {
      // Unauthenticated or public viewer
    }
    const { searchParams } = new URL(req.url);
    const requestedScope = searchParams.get("scope") === "GLOBAL" ? "GLOBAL" : "CAMPUS";

    const db = getDb();
    let userInstitutionId: string | null = null;
    let collegeName = "Your Campus";

    if (user) {
      const profile = await db.query.userProfiles.findFirst({
        where: eq(userProfiles.userId, user.id),
        with: { institution: true },
      });
      if (profile) {
        userInstitutionId = profile.institutionId;
        collegeName = profile.institution?.name?.split(",")[0] || "Your Campus";
      }
    }

    // Determine query conditions based on scope
    const showSeeded = await getShowSeededPosts();
    const conditions = [
      eq(posts.status, "PUBLISHED"),
      communityPostVisibleSql(null),
      notAiAuthor(posts.authorId),
      ...(showSeeded ? [] : [eq(posts.isSeeded, false)]),
    ];
    if (requestedScope === "CAMPUS" && userInstitutionId) {
      conditions.push(eq(posts.institutionId, userInstitutionId));
    } else {
      conditions.push(campusOnlyVisibleSql(null));
    }

    // Query published posts (up to 300 to aggregate full trends)
    const recentPosts = await db.query.posts.findMany({
      where: and(...conditions),
      orderBy: [desc(posts.createdAt)],
      limit: 300,
      with: {
        author: { columns: PUBLIC_PROFILE_COLUMNS },
        institution: true,
        votes: true,
        comments: true,
      },
    });

    // 1. Hashtags. A tag needs two different people, so one account repeating itself never trends.
    const tagSql =
      requestedScope === "CAMPUS" && userInstitutionId
        ? sql`
          SELECT 
            LOWER((regexp_matches(body, '#[a-zA-Z0-9_]+', 'g'))[1]) as tag,
            count(*)::int as count
          FROM posts
          WHERE status = 'PUBLISHED' AND is_seeded = false AND institution_id = ${userInstitutionId}
          GROUP BY 1
          HAVING count(DISTINCT coalesce(author_id, id)) >= 2
          ORDER BY count(DISTINCT coalesce(author_id, id)) DESC, count DESC
          LIMIT 12;
        `
        : sql`
          SELECT 
            LOWER((regexp_matches(body, '#[a-zA-Z0-9_]+', 'g'))[1]) as tag,
            count(*)::int as count
          FROM posts
          WHERE status = 'PUBLISHED' AND is_seeded = false AND (scope <> 'CAMPUS' OR community_id IS NOT NULL)
          GROUP BY 1
          HAVING count(DISTINCT coalesce(author_id, id)) >= 2
          ORDER BY count(DISTINCT coalesce(author_id, id)) DESC, count DESC
          LIMIT 12;
        `;

    const tagResults = await db.execute(tagSql);
    const rows = ((tagResults.rows || []) as Array<{ tag: string; count: number }>).slice();

    // If campus scope has fewer than 4 results, fill with global trends
    if (requestedScope === "CAMPUS" && rows.length < 4) {
      const globalTags = await db.execute(sql`
        SELECT 
          LOWER((regexp_matches(body, '#[a-zA-Z0-9_]+', 'g'))[1]) as tag,
          count(*)::int as count
        FROM posts
        WHERE status = 'PUBLISHED' AND is_seeded = false AND (scope <> 'CAMPUS' OR community_id IS NOT NULL)
        GROUP BY 1
        HAVING count(DISTINCT coalesce(author_id, id)) >= 2
        ORDER BY count(DISTINCT coalesce(author_id, id)) DESC, count DESC
        LIMIT 10;
      `);
      const existingTags = new Set(rows.map((r) => r.tag.toLowerCase()));
      for (const gr of (globalTags.rows || []) as Array<{ tag: string; count: number }>) {
        if (!existingTags.has(gr.tag.toLowerCase())) {
          rows.push(gr);
          existingTags.add(gr.tag.toLowerCase());
        }
      }
    }

    const categoryPrefix = requestedScope === "CAMPUS" && userInstitutionId ? `Trending in ${collegeName}` : "Trending on CampusLoop";

    function formatDisplayTag(rawTag: string): string {
      const clean = rawTag.replace(/^#/, "");
      if (!clean) return "#";
      return `#${clean.charAt(0).toUpperCase()}${clean.slice(1)}`;
    }

    const trends: TrendItem[] = rows.slice(0, 10).map((r) => ({
      category: categoryPrefix,
      topic: formatDisplayTag(r.tag),
      postCount: Number(r.count),
      formattedCount: Number(r.count) === 1 ? "1 post" : `${r.count} posts`,
      href: `/hashtag/${encodeURIComponent(r.tag.replace(/^#/, "").toLowerCase())}`,
    }));

    // 2. Extract Top News / Discussions (highest engagement)
    const newsSource =
      recentPosts.length > 0
        ? recentPosts
        : await db.query.posts.findMany({
            where: and(eq(posts.status, "PUBLISHED"), communityPostVisibleSql(null), campusOnlyVisibleSql(null)),
            orderBy: [desc(posts.createdAt)],
            limit: 50,
            with: { author: { columns: PUBLIC_PROFILE_COLUMNS }, institution: true, votes: true, comments: true },
          });

    const newsItems: NewsItem[] = newsSource
      .map((p) => {
        const score = (p.votes || []).length + (p.comments || []).length * 2;
        return { post: p, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map(({ post: p }) => {
        const title = cleanSnippet(p.title || p.body, 80) || "Campus Buzz Discussion";
        const postTotal = (p.votes || []).length + (p.comments || []).length;
        const inst = p.institution?.name?.split(",")[0] || collegeName;
        return {
          id: p.id,
          headline: title,
          category: `Campus Buzz · ${inst}`,
          timeAgo: formatTimeAgo(p.createdAt),
          postCount: `${postTotal} interactions`,
          authorName: hidesAuthor(p) ? "Anonymous Student" : p.author?.displayName || "Student",
          authorAvatar: hidesAuthor(p) ? null : p.author?.avatarUrl || null,
          href: `/post/${p.id}`,
        };
      });

    return NextResponse.json({
      trends,
      news: newsItems,
      scope: requestedScope,
      collegeName,
    });
  } catch (error) {
    console.error("Error generating trends:", error);
    return NextResponse.json({
      trends: [],
      news: [],
      scope: "GLOBAL",
      collegeName: "Campus",
    });
  }
}
