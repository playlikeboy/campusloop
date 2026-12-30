import { campusOnlyVisibleSql } from "@/server/posts/post-visibility";
import { and, desc, eq } from "drizzle-orm";
import { notAiAuthor } from "@/server/ai-buddy/sql";
import { getDb } from "@/server/db";
import { posts } from "@/server/db/schema";
import { getShowSeededPosts } from "@/server/platform/platform-config";

export interface TrendingHashtag {
  tag: string;
  count: number;
  formattedCount: string;
  category: string;
  isHot?: boolean;
  source: "campus" | "social" | "global";
  href?: string;
}

/** Shown after tags members really use. These are ideas, not trends, so they carry no post count. */
const SUGGESTED_TAGS: ReadonlyArray<{ tag: string; category: string }> = [
  { tag: "#HostelLife", category: "Campus life" },
  { tag: "#CampusConfessions", category: "Confessions" },
  { tag: "#CampusHelp", category: "Student help" },
  { tag: "#EndsemSurvivors", category: "Exams" },
  { tag: "#PlacementSeason", category: "Careers" },
  { tag: "#Internships", category: "Careers" },
  { tag: "#StudyAbroad", category: "Careers" },
  { tag: "#Hackathon", category: "Tech events" },
  { tag: "#Tech", category: "Tech" },
  { tag: "#AI", category: "Tech" },
  { tag: "#LeetCode", category: "Coding" },
  { tag: "#NextJS", category: "Coding" },
  { tag: "#BuildInPublic", category: "Startups" },
  { tag: "#Startups", category: "Startups" },
  { tag: "#Gaming", category: "Gaming" },
  { tag: "#MusicJams", category: "Music" },
  { tag: "#IndieMusic", category: "Music" },
  { tag: "#Football", category: "Sport" },
  { tag: "#Cricket", category: "Sport" },
];

/** One person repeating a tag is not a trend. */
const MIN_PEOPLE_PER_TREND = 2;

interface DbTag {
  count: number;
  people: ReadonlySet<string>;
  campusId: string | null;
}

interface CacheEntry {
  timestamp: number;
  data: Map<string, DbTag>;
}

let cachedDbTags: CacheEntry | null = null;
const CACHE_TTL_MS = 45 * 1000; // 45 seconds

/**
 * Fetch and aggregate active hashtags from real database posts
 */
async function getAggregatedDbHashtags(): Promise<Map<string, DbTag>> {
  const now = Date.now();
  if (cachedDbTags && now - cachedDbTags.timestamp < CACHE_TTL_MS) {
    return cachedDbTags.data;
  }

  const tagMap = new Map<string, DbTag>();

  try {
    const db = getDb();
    const showSeeded = await getShowSeededPosts();
    const recentPosts = await db.query.posts.findMany({
      where: and(
        eq(posts.status, "PUBLISHED"),
        campusOnlyVisibleSql(null),
        notAiAuthor(posts.authorId),
        showSeeded ? undefined : eq(posts.isSeeded, false)
      ),
      orderBy: [desc(posts.createdAt)],
      limit: 300,
      columns: {
        id: true,
        authorId: true,
        body: true,
        institutionId: true,
      },
    });

    for (const post of recentPosts) {
      const text = post.body || "";
      const tags = new Set((text.match(/#([a-zA-Z0-9_\u0900-\u097F]+)/g) ?? []).map((tag) => tag.toLowerCase()));
      for (const key of tags) {
        const existing = tagMap.get(key);
        tagMap.set(key, {
          count: (existing?.count ?? 0) + 1,
          // Posts without an author id (confessions) count as one person each.
          people: new Set([...(existing?.people ?? []), post.authorId ?? post.id]),
          campusId: existing ? existing.campusId : post.institutionId,
        });
      }
    }
  } catch {
    // Without the database the suggestions below still show.
  }

  cachedDbTags = { timestamp: now, data: tagMap };
  return tagMap;
}

export interface GetTrendingHashtagsOptions {
  query?: string;
  campusId?: string | null;
  limit?: number;
}

/**
 * Hashtags for the composer, mentions and search: tags members use, then
 * suggestions. Without a query, a tag needs two people to be listed.
 */
export async function getTrendingHashtags({
  query = "",
  campusId,
  limit = 12,
}: GetTrendingHashtagsOptions = {}): Promise<TrendingHashtag[]> {
  const dbTags = await getAggregatedDbHashtags();
  const cleanQ = query.trim().toLowerCase().replace(/^#/, "");

  const resultsMap = new Map<string, TrendingHashtag>();

  // 1. Tags from real posts
  for (const [key, item] of dbTags.entries()) {
    if (cleanQ ? !key.includes(cleanQ) : item.people.size < MIN_PEOPLE_PER_TREND) {
      continue;
    }

    // Capitalize first letter or preserve known casing
    const displayTag = key.startsWith("#") ? key : `#${key}`;
    const formattedTag = displayTag.charAt(0) + displayTag.charAt(1).toUpperCase() + displayTag.slice(2);

    const isCampusMatch = campusId && item.campusId === campusId;

    resultsMap.set(key, {
      tag: formattedTag,
      count: item.count,
      formattedCount: `${item.count} ${item.count === 1 ? "post" : "posts"}`,
      category: isCampusMatch ? "Trending on Your Campus" : "Trending on CampusLoop",
      isHot: item.count >= 10,
      source: isCampusMatch ? "campus" : "global",
      href: `/hashtag/${encodeURIComponent(key.replace(/^#/, ""))}`,
    });
  }

  // 2. Suggestions, for tags nobody has used yet
  for (const { tag, category } of SUGGESTED_TAGS) {
    const key = tag.toLowerCase();
    if (resultsMap.has(key) || (cleanQ && !key.includes(cleanQ))) continue;
    resultsMap.set(key, {
      tag,
      count: 0,
      formattedCount: "Suggested",
      category,
      source: "social",
      href: `/hashtag/${encodeURIComponent(key.replace(/^#/, ""))}`,
    });
  }

  // Sort:
  // - Matches starting with query come first
  // - Campus DB matches come second
  // - High post counts come third
  const sorted = Array.from(resultsMap.values()).sort((a, b) => {
    const aKey = a.tag.toLowerCase().replace(/^#/, "");
    const bKey = b.tag.toLowerCase().replace(/^#/, "");

    if (cleanQ) {
      const aStarts = aKey.startsWith(cleanQ);
      const bStarts = bKey.startsWith(cleanQ);
      if (aStarts && !bStarts) return -1;
      if (!aStarts && bStarts) return 1;
    }

    if (a.source === "campus" && b.source !== "campus") return -1;
    if (a.source !== "campus" && b.source === "campus") return 1;

    return b.count - a.count;
  });

  return sorted.slice(0, limit);
}
