import { campusOnlyVisibleSql, communityPostVisibleSql } from "@/server/posts/post-visibility";
import { notAiAuthor } from "@/server/ai-buddy/sql";
import { and, eq, gte, inArray, isNull, lt, ne, or, type SQL, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { posts, userProfiles } from "@/server/db/schema";
import { formatApiFeedPosts, normalizeApiFeedSort, resolveFeedPage } from "@/server/feed/feed";
import { authorWeeklyCapSql } from "@/server/feed/feed-author-cap";
import { getSeededMixConfig, getShowSeededPosts } from "@/server/platform/platform-config";
import { interleaveSeeded, seededPageSplit } from "@/server/feed/seeded-mix";
import { getRankingVariant } from "@/server/recommendations/experiments";
import { EMPTY_AFFINITY, getViewerAffinity } from "@/server/recommendations/viewer-affinity";
import { IsolateCache } from "@/server/platform/isolate-cache";
import { getRedis } from "@/server/platform/redis";
import { isViewerProfile } from "@/server/auth/viewer";
import { getCachedAuthUser } from "@/server/platform/server-cache";

export const dynamic = "force-dynamic";

type FeedProfile = {
  id: string;
  institutionId: string | null;
  feedVisibility: string | null;
  targetInstitutionIds: string[];
  showAiPosts?: boolean;
};

// Profile fields the feed needs change rarely; the anonymity toggle also sends
// `visibility` explicitly, so a 60s isolate cache is safe and saves a round trip.
const profileCache = new IsolateCache<FeedProfile | null>(60_000);

/** Ranked sorts that take longer than this fall back to the chronological feed. */
const RANKED_BUDGET_MS = 5000;

/** Logged-out responses are identical for everyone, so they are edge-cached briefly. */
const ANON_EDGE_TTL_SECONDS = 30;

// Redis rather than the Cache API: with Smart Placement, requests run in many
// colos and the Cache API is per-colo, so it almost never hit.
const anonMemo = new IsolateCache<string>(ANON_EDGE_TTL_SECONDS * 1000, 200);

/** Real posts per campus in the last 7 days, for the seeded switch-off. */
const campusRealPosts = new IsolateCache<number>(10 * 60_000, 500);

/**
 * Real posts at one campus in the last 7 days: published, not seeded, not by an
 * AI persona and not the @campusloop welcome posts.
 */
async function realPostsThisWeek(institutionId: string): Promise<number> {
  const hit = campusRealPosts.get(institutionId);
  if (hit !== undefined) return hit;
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(posts)
    .where(
      and(
        eq(posts.institutionId, institutionId),
        eq(posts.status, "PUBLISHED"),
        eq(posts.isSeeded, false),
        gte(posts.createdAt, new Date(Date.now() - 7 * 86_400_000)),
        notAiAuthor(posts.authorId),
        sql`not exists (select 1 from user_profiles o where o.id = ${posts.authorId} and o.username = 'campusloop')`
      )
    );
  const n = Number(row?.n ?? 0);
  campusRealPosts.set(institutionId, n);
  return n;
}

export async function GET(req: Request) {
  const started = performance.now();
  const marks: string[] = [];
  const mark = (name: string, since: number) => marks.push(`${name};dur=${Math.round(performance.now() - since)}`);

  try {
    // Independent of the viewer: start it alongside auth.
    const showSeededPromise = getShowSeededPosts();
    const seededMixPromise = getSeededMixConfig();

    let user = null;
    const tAuth = performance.now();
    try {
      user = await getCachedAuthUser();
    } catch {
      // Unauthenticated or public viewer
    }
    mark("auth", tAuth);

    const url = new URL(req.url);
    const isCacheableAnon =
      !user &&
      !url.searchParams.get("seenIds") &&
      !url.searchParams.get("excludeIds") &&
      !req.headers.get("x-seen-ids");
    const anonKey = isCacheableAnon ? `feed:anon:v2:${url.search}` : null;
    if (anonKey) {
      let body = anonMemo.get(anonKey);
      if (!body) {
        body = (await getRedis()?.get<string>(anonKey).catch(() => null)) ?? undefined;
        if (body && typeof body !== "string") body = JSON.stringify(body);
        if (body) anonMemo.set(anonKey, body);
      }
      if (body) {
        return new Response(body, {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": `public, s-maxage=${ANON_EDGE_TTL_SECONDS}`,
            "X-Feed-Cache": "HIT",
          },
        });
      }
    }

    const { searchParams } = new URL(req.url);
    const scope = searchParams.get("scope") as "CAMPUS" | "GLOBAL" | null;
    const type = searchParams.get("type");
    const sort = normalizeApiFeedSort(searchParams.get("sort"));
    const visibility = searchParams.get("visibility");
    const page = Math.max(1, Number(searchParams.get("page")) || 1);
    const limit = Math.min(Math.max(1, Number(searchParams.get("limit")) || 20), 50);
    const offset = (page - 1) * limit;
    const hashtag = searchParams.get("hashtag");

    const rawSeed = searchParams.get("seed");
    const parsedSeed = rawSeed === null ? undefined : Number(rawSeed);
    const seed = Number.isFinite(parsedSeed) ? Math.trunc(parsedSeed as number) : undefined;

    // A scroll session keeps the same membership snapshot, preventing new posts
    // from pushing older results between page requests.
    const beforeParam = searchParams.get("before");

    const db = getDb();

    let profileId: string | null = null;
    let institutionId: string | null = null;
    let userFeedVisibility: string | null = null;
    let targetInstitutionIds: string[] = [];
    let showAiPosts = true;

    if (user) {
      const tProfile = performance.now();
      let profile = profileCache.get(user.id);
      if (profile === undefined) {
        const row = await db.query.userProfiles.findFirst({
          where: eq(userProfiles.userId, user.id),
          columns: { id: true, institutionId: true, feedVisibility: true, targetInstitutionIds: true, showAiPosts: true },
        });
        profile = row
          ? {
              id: row.id,
              institutionId: row.institutionId,
              feedVisibility: row.feedVisibility,
              targetInstitutionIds: (row.targetInstitutionIds as string[]) || [],
              showAiPosts: row.showAiPosts,
            }
          : null;
        profileCache.set(user.id, profile);
      }
      mark("profile", tProfile);
      if (profile) {
        profileId = profile.id;
        institutionId = profile.institutionId;
        userFeedVisibility = profile.feedVisibility;
        targetInstitutionIds = (profile.targetInstitutionIds as string[]) || [];
        showAiPosts = profile.showAiPosts !== false;
      }
    }

    const tCtx = performance.now();
    const [isViewer, showSeededGlobal, affinity, seededMix] = await Promise.all([
      institutionId ? isViewerProfile({ institutionId }) : Promise.resolve(false),
      showSeededPromise,
      getViewerAffinity(profileId),
      seededMixPromise,
    ]);
    // A campus with enough real posts this week sees no seeded posts at all.
    let showSeeded = showSeededGlobal && seededMix.ratio > 0;
    if (showSeeded && institutionId && !isViewer && seededMix.offThreshold > 0) {
      const realCount = await realPostsThisWeek(institutionId).catch(() => 0);
      if (realCount >= seededMix.offThreshold) {
        showSeeded = false;
        marks.push("seeded;desc=campus-off");
      }
    }
    mark("context", tCtx);
    // Private and unlisted community posts only reach members (anonymous viewers get public ones only).
    // Posts shared with one college only reach that college.
    const conditions: SQL[] = [
      eq(posts.status, "PUBLISHED"),
      communityPostVisibleSql(profileId),
      campusOnlyVisibleSql(profileId),
    ];

    // Blocks are a visibility rule, not a ranking signal: either direction removes the author.
    if (affinity.blockedUserIds.length > 0) {
      conditions.push(
        sql`(${posts.authorId} is null or ${posts.authorId} not in (${sql.join(
          affinity.blockedUserIds.map((id) => sql`${id}`),
          sql`, `
        )}))`
      );
    }

    // CampusLoop AI personas' posts: hidden when the member turned them off in
    // Settings or picked the "No AI posts" filter (?ai=0), and never ranked as
    // trending, so the app never looks busier than it is.
    const aiParam = searchParams.get("ai");
    const rankedSorts = new Set(["trending", "viral", "top_voted", "most_discussed", "spicy"]);
    if (aiParam === "0" || (!showAiPosts && aiParam !== "1") || rankedSorts.has(sort)) {
      conditions.push(notAiAuthor(posts.authorId));
    }

    const parsedBefore = beforeParam ? new Date(beforeParam) : null;
    const before = parsedBefore && !Number.isNaN(parsedBefore.getTime()) ? parsedBefore : null;
    if (before) conditions.push(lt(posts.createdAt, before));

    if (scope === "CAMPUS") {
      if (isViewer && targetInstitutionIds.length > 0) {
        conditions.push(inArray(posts.institutionId, targetInstitutionIds));
      } else if (institutionId && !isViewer) {
        conditions.push(eq(posts.institutionId, institutionId));
      }
    }

    // A college page lists that college's posts, whoever is looking.
    const collegeId = searchParams.get("institutionId");
    if (collegeId) conditions.push(eq(posts.institutionId, collegeId));

    const excludeIdsParam = searchParams.get("excludeIds");
    const seenIdsParam = searchParams.get("seenIds") || req.headers.get("x-seen-ids");

    const combinedSeenIds: string[] = [];
    if (excludeIdsParam) {
      combinedSeenIds.push(
        ...excludeIdsParam
          .split(",")
          .map((s) => s.trim())
          .filter((s) => s.length > 0 && /^[a-zA-Z0-9_-]+$/.test(s))
      );
    }
    if (seenIdsParam) {
      combinedSeenIds.push(
        ...seenIdsParam
          .split(",")
          .map((s) => s.trim())
          .filter((s) => s.length > 0 && /^[a-zA-Z0-9_-]+$/.test(s))
      );
    }

    const uniqueSeenIds = Array.from(new Set(combinedSeenIds))
      .filter((id) => /^[a-zA-Z0-9_-]+$/.test(id))
      .slice(0, 500);

    if (uniqueSeenIds.length > 0) {
      conditions.push(
        sql`${posts.id} NOT IN (${sql.join(
          uniqueSeenIds.map((eid) => sql`${eid}`),
          sql`, `
        )})`
      );
    }

    if (sort === "memes" || (type && (type === "MEME" || type === "memes"))) {
      conditions.push(eq(posts.type, "MEME"));
    } else if (type === "MEDIA" || type === "media") {
      conditions.push(
        sql`(${posts.body} ILIKE '%![%http%' OR ${posts.body} ILIKE '%.jpg%' OR ${posts.body} ILIKE '%.png%' OR ${posts.body} ILIKE '%.webp%')`
      );
    } else if (type && type !== "ALL" && type !== "all") {
      conditions.push(eq(posts.type, type as (typeof posts.type.enumValues)[number]));
    }

    // A repost of a confession is a named copy of someone else's confession. It
    // adds nothing to the Confessions feed and is stored with the reposter's name.
    if (type === "CONFESSION") {
      conditions.push(isNull(posts.repostOfId));
    }

    // Confessions are by definition anonymous; never block them due to visibility filter
    if (type !== "CONFESSION") {
      const explicitVisibility = visibility && visibility !== "all" ? visibility : null;
      const effectiveVisibility =
        explicitVisibility || (userFeedVisibility === "NON_ANONYMOUS" ? "non_anonymous" : "all");

      if (effectiveVisibility === "anonymous") {
        conditions.push(eq(posts.isAnonymous, true));
      } else if (effectiveVisibility === "verified") {
        // Verified only: named posts by verified students (see src/lib/account/trust.ts).
        conditions.push(eq(posts.isAnonymous, false));
        conditions.push(
          sql`${posts.authorId} IN (SELECT ${userProfiles.id} FROM ${userProfiles} WHERE ${userProfiles.isCollegeVerified} = true OR ${userProfiles.role} = 'ADMIN')`
        );
      } else if (
        effectiveVisibility === "public" ||
        effectiveVisibility === "non_anonymous" ||
        effectiveVisibility === "NON_ANONYMOUS"
      ) {
        conditions.push(eq(posts.isAnonymous, false));
      }
    }

    if (hashtag) {
      const cleanHashtag = decodeURIComponent(hashtag).replace(/^#/, "").trim();
      if (cleanHashtag) {
        const hashtagCondition = or(
          sql`${posts.body} ILIKE ${`%#${cleanHashtag}%`}`,
          sql`${posts.body} ILIKE ${`%#%${cleanHashtag}%`}`,
          sql`${posts.body} ILIKE ${`%${cleanHashtag}%`}`
        );
        if (hashtagCondition) {
          conditions.push(hashtagCondition);
        }
      }
    }

    const authorId = searchParams.get("authorId");
    const authorUsername = searchParams.get("authorUsername");
    const authorFeed = Boolean(authorId || authorUsername);

    // A person's posts never include confessions, named or not: listing them
    // under a profile would tie the confession to that person.
    if (authorId) {
      conditions.push(eq(posts.authorId, authorId));
      conditions.push(eq(posts.isAnonymous, false));
      conditions.push(ne(posts.type, "CONFESSION"));
    } else if (authorUsername) {
      const targetUser = await db.query.userProfiles.findFirst({
        where: eq(userProfiles.username, authorUsername.toLowerCase().trim()),
      });
      if (targetUser) {
        conditions.push(eq(posts.authorId, targetUser.id));
        conditions.push(eq(posts.isAnonymous, false));
        conditions.push(ne(posts.type, "CONFESSION"));
      }
    }

    // One account can't fill the page. A profile and a hashtag page list everything.
    if (!authorFeed && !hashtag) {
      conditions.push(authorWeeklyCapSql({ perCampus: scope === "CAMPUS" || Boolean(collegeId), before }));
    }

    // Seeded posts: a person's own posts list is left alone. Everywhere else
    // they never appear in Latest, and in ranked sorts they are capped to the
    // configured share of each page (see src/server/feed/seeded-mix.ts).
    const seededAllowed = showSeeded || (authorFeed && showSeededGlobal);
    const mixSeeded = showSeeded && !authorFeed && sort !== "latest";
    if (!seededAllowed || (!authorFeed && sort === "latest")) {
      conditions.push(eq(posts.isSeeded, false));
    }

    const variant = getRankingVariant(profileId);
    const pageOptions = {
      conditions,
      limit,
      offset,
      userInstitutionId: scope === "GLOBAL" ? null : institutionId,
      seenIds: uniqueSeenIds,
      viewerProfileId: profileId,
      seed,
      // Control arm keeps safety filtering but ranks without learned preferences.
      affinity:
        variant === "control" ? { ...EMPTY_AFFINITY, blockedUserIds: affinity.blockedUserIds } : affinity,
      // v3 falls back to v2 inside resolveFeedPage if the stats table is missing.
      rankingVersion: variant === "ranking-v3" ? ("v3" as const) : ("v2" as const),
      viewerCampusId: institutionId,
    };
    if (variant === "ranking-v3") marks.push("ranker;desc=v3");
    // Ranking is an enhancement: if a scored sort fails, serve the
    // chronological feed rather than an empty timeline.
    const tRank = performance.now();
    // A ranked sort gets a time budget; past it, the chronological query answers instead.
    const rankPage = (options: typeof pageOptions) => {
      const ranked =
        sort === "latest"
          ? resolveFeedPage({ ...options, sort })
          : Promise.race([
              resolveFeedPage({ ...options, sort }),
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error(`ranked feed exceeded ${RANKED_BUDGET_MS}ms`)), RANKED_BUDGET_MS)
              ),
            ]);
      return ranked.catch((error) => {
        if (sort === "latest") throw error;
        console.error(`Ranked feed (${sort}) failed, falling back to latest:`, error);
        marks.push("fallback;desc=latest");
        return resolveFeedPage({ ...options, sort: "latest" });
      });
    };
    let rawFeed: Awaited<ReturnType<typeof resolveFeedPage>>;
    const split = seededPageSplit(limit, seededMix.ratio);
    if (mixSeeded && split.seeded > 0) {
      // Real posts fill the page; seeded posts get their own capped slice.
      // When a seeded slot goes unused the page takes one more real post, so a
      // page is only short when real posts run out (the client dedupes by id).
      const [realPage, seededPage] = await Promise.all([
        rankPage({ ...pageOptions, conditions: [...conditions, eq(posts.isSeeded, false)], limit, offset: (page - 1) * split.real }),
        rankPage({
          ...pageOptions,
          conditions: [...conditions, eq(posts.isSeeded, true)],
          limit: split.seeded,
          offset: (page - 1) * split.seeded,
        }),
      ]);
      if (realPage.length === 0) {
        // Real posts have run out: keep the feed going with starter posts
        // (labelled in the card) instead of ending it.
        rawFeed = await rankPage({
          ...pageOptions,
          conditions: [...conditions, eq(posts.isSeeded, true)],
          limit,
          offset: (page - 1) * limit,
        });
      } else {
        rawFeed = interleaveSeeded(realPage, seededPage, { ratio: seededMix.ratio, limit });
        if (realPage.length < split.real) {
          // Last page of real posts: the unused seeded slice tops it up.
          const used = new Set(rawFeed.map((p) => p.id));
          rawFeed = [...rawFeed, ...seededPage.filter((p) => !used.has(p.id))].slice(0, limit);
        }
      }
      marks.push(`seeded;desc=${rawFeed.filter((p) => p.isSeeded).length}`);
    } else {
      rawFeed = await rankPage(mixSeeded ? { ...pageOptions, conditions: [...conditions, eq(posts.isSeeded, false)] } : pageOptions);
    }
    mark("rank", tRank);
    const tFormat = performance.now();
    const feed = await formatApiFeedPosts(rawFeed, profileId);
    mark("format", tFormat);
    mark("total", started);

    const response = NextResponse.json(feed);
    response.headers.set("Server-Timing", marks.join(", "));
    if (anonKey) {
      response.headers.set("Cache-Control", `public, s-maxage=${ANON_EDGE_TTL_SECONDS}`);
      response.headers.set("X-Feed-Cache", "MISS");
      const body = JSON.stringify(feed);
      anonMemo.set(anonKey, body);
      await getRedis()
        ?.set(anonKey, body, { ex: ANON_EDGE_TTL_SECONDS })
        .catch(() => {});
    } else {
      response.headers.set("Cache-Control", "private, no-store");
    }
    return response;
  } catch (error) {
    console.error("Error fetching feed:", error);
    return NextResponse.json({ error: "Failed to fetch feed" }, { status: 500 });
  }
}
