import { and, asc, desc, eq, inArray, ne, or, type SQL, sql } from "drizzle-orm";

import { getDb } from "@/server/db";
import { hidesAuthor, isConfession, stripHiddenAuthor } from "@/lib/content/confession-privacy";
import {
  comments,
  externalPosts,
  follows,
  institutions,
  posts,
  reports,
  userProfiles,
  votes,
} from "@/server/db/schema";
import type { ExternalPostInfo } from "@/lib/feed/feed-post";
import {
  type ActiveBoost,
  applicableBoosts,
  buildBoostMultiplierSql,
  buildBoostTierSql,
  loadActiveBoosts,
  paidBoostPostIds,
} from "./feed-boosts";
import { loadFollowedPostActivity } from "./feed-social-context";
import { communityPostVisibleSql } from "@/server/posts/post-visibility";
import { applyAuthorDiversityReranking } from "@/server/recommendations/diversity-reranker";
import { isEngagementStatsUnavailable, noteStatsError } from "@/server/recommendations/engagement-stats";
import { getPhoenixValueScoreSql } from "@/server/recommendations/phoenix-ranker";
import { selectV3PageIds } from "@/server/recommendations/ranking-v3";
import type { ViewerAffinity } from "@/server/recommendations/viewer-affinity";
import { RANKING_WEIGHTS } from "@/server/recommendations/ranking-constants";
import { getAddictiveReelsScoreSql } from "@/server/reels/algorithm";

export type FeedPost = {
  id: string;
  type: "NORMAL" | "ANONYMOUS" | "CONFESSION" | "POLL" | "QUESTION" | "MEME" | "EVENT" | "LOST_FOUND";
  scope: "CAMPUS" | "STATE" | "INDIA" | "GLOBAL";
  title: string | null;
  body: string;
  isAnonymous: boolean;
  pseudonym: string | null;
  status: "PUBLISHED" | "HIDDEN" | "DELETED" | "PENDING_REVIEW";
  riskScore: number;
  createdAt: Date;
  authorDisplayName: string | null;
  authorUsername: string | null;
  institutionName: string;
  institutionState: string | null;
  commentCount: number;
  voteScore: number;
  reportCount: number;
};

export type FeedFilter = "trending" | "latest" | "confessions" | "polls" | "questions";

const published = eq(posts.status, "PUBLISHED");
const commentCountSql = sql<number>`coalesce((select count(*)::int from ${comments} where ${comments.postId} = "posts"."id" and ${comments.status} = 'PUBLISHED'), 0)`;
const voteScoreSql = sql<number>`coalesce((select sum(${votes.value})::int from ${votes} where ${votes.postId} = "posts"."id"), 0)`;
const reportCountSql = sql<number>`coalesce((select count(*)::int from ${reports} where ${reports.targetType} = 'POST' and ${reports.targetId} = "posts"."id"), 0)`;
const trendingSql = sql<number>`(${voteScoreSql} + ${commentCountSql} - ${reportCountSql})`;

function filterCondition(filter: FeedFilter) {
  if (filter === "confessions") {
    return eq(posts.type, "CONFESSION");
  }

  if (filter === "polls") {
    return eq(posts.type, "POLL");
  }

  if (filter === "questions") {
    return eq(posts.type, "QUESTION");
  }

  return undefined;
}

function normalizeFilter(value?: string): FeedFilter {
  if (value === "trending" || value === "confessions" || value === "polls" || value === "questions") {
    return value;
  }

  return "latest";
}

export function getFeedFilter(value?: string) {
  return normalizeFilter(value);
}

const hiddenAuthorSql = sql`(${posts.isAnonymous} = true or ${posts.type} = 'CONFESSION')`;

function feedSelect() {
  return {
    id: posts.id,
    type: posts.type,
    scope: posts.scope,
    title: posts.title,
    body: posts.body,
    isAnonymous: posts.isAnonymous,
    pseudonym: posts.pseudonym,
    status: posts.status,
    riskScore: posts.riskScore,
    createdAt: posts.createdAt,
    // Anonymous posts and every confession leave without an author name.
    authorDisplayName: sql<string | null>`case when ${hiddenAuthorSql} then null else ${userProfiles.displayName} end`,
    authorUsername: sql<string | null>`case when ${hiddenAuthorSql} then null else ${userProfiles.username} end`,
    institutionName: institutions.name,
    institutionState: institutions.state,
    commentCount: commentCountSql,
    voteScore: voteScoreSql,
    reportCount: reportCountSql,
  };
}

export async function getCampusFeed(institutionId: string, filterValue?: string) {
  const db = getDb();
  const filter = getFeedFilter(filterValue);
  const typeFilter = filterCondition(filter);
  const where = typeFilter
    ? and(eq(posts.institutionId, institutionId), published, typeFilter)
    : and(eq(posts.institutionId, institutionId), published);

  return db
    .select(feedSelect())
    .from(posts)
    .leftJoin(userProfiles, eq(posts.authorId, userProfiles.id))
    .innerJoin(institutions, eq(posts.institutionId, institutions.id))
    .where(where)
    .orderBy(filter === "trending" ? desc(trendingSql) : desc(posts.createdAt))
    .limit(40);
}

export async function getGlobalFeed(
  profile: { institutionId: string },
  state: string | null,
  filterValue?: string
) {
  const db = getDb();
  const filter = getFeedFilter(filterValue);
  const typeFilter = filterCondition(filter);
  const scopeFilter = state
    ? or(
        inArray(posts.scope, ["GLOBAL", "INDIA"]),
        and(eq(posts.scope, "STATE"), eq(institutions.state, state)),
        eq(posts.institutionId, profile.institutionId)
      )
    : or(inArray(posts.scope, ["GLOBAL", "INDIA"]), eq(posts.institutionId, profile.institutionId));
  const where = typeFilter ? and(published, scopeFilter, typeFilter) : and(published, scopeFilter);

  return db
    .select(feedSelect())
    .from(posts)
    .leftJoin(userProfiles, eq(posts.authorId, userProfiles.id))
    .innerJoin(institutions, eq(posts.institutionId, institutions.id))
    .where(where)
    .orderBy(filter === "trending" ? desc(trendingSql) : desc(posts.createdAt))
    .limit(40);
}

export async function getConfessionsFeed(institutionId: string, scope: "campus" | "india" = "campus") {
  const db = getDb();
  const where =
    scope === "india"
      ? and(published, eq(posts.type, "CONFESSION"), inArray(posts.scope, ["INDIA", "GLOBAL"]))
      : and(published, eq(posts.type, "CONFESSION"), eq(posts.institutionId, institutionId));

  return db
    .select(feedSelect())
    .from(posts)
    .leftJoin(userProfiles, eq(posts.authorId, userProfiles.id))
    .innerJoin(institutions, eq(posts.institutionId, institutions.id))
    .where(where)
    .orderBy(desc(trendingSql), desc(posts.createdAt))
    .limit(40);
}

export async function getPollFeed(institutionId: string, scope: "campus" | "global" = "campus") {
  const db = getDb();
  const where =
    scope === "global"
      ? and(published, eq(posts.type, "POLL"), inArray(posts.scope, ["GLOBAL", "INDIA"]))
      : and(published, eq(posts.type, "POLL"), eq(posts.institutionId, institutionId));

  return db
    .select(feedSelect())
    .from(posts)
    .leftJoin(userProfiles, eq(posts.authorId, userProfiles.id))
    .innerJoin(institutions, eq(posts.institutionId, institutions.id))
    .where(where)
    .orderBy(desc(posts.createdAt))
    .limit(40);
}

export async function getVisibleProfilePosts(profileId: string) {
  const db = getDb();

  return db
    .select(feedSelect())
    .from(posts)
    .leftJoin(userProfiles, eq(posts.authorId, userProfiles.id))
    .innerJoin(institutions, eq(posts.institutionId, institutions.id))
    .where(and(published, eq(posts.authorId, profileId), eq(posts.isAnonymous, false), ne(posts.type, "CONFESSION")))
    .orderBy(desc(posts.createdAt))
    .limit(30);
}

// ─── API Feed Sort Engine (used by /api/feed) ───

export type ApiFeedSort =
  | "for_you"
  | "reels"
  | "latest"
  | "trending"
  | "viral"
  | "memes"
  | "spicy"
  | "top_voted"
  | "most_discussed"
  | "random";

const recentVoteScoreSql = sql<number>`coalesce((select sum(${votes.value})::int from ${votes} where ${votes.postId} = "posts"."id" and ${votes.createdAt} > now() - interval '7 days'), 0)`;
const recentCommentCountSql = sql<number>`coalesce((select count(*)::int from ${comments} where ${comments.postId} = "posts"."id" and ${comments.status} = 'PUBLISHED' and ${comments.createdAt} > now() - interval '7 days'), 0)`;
const totalVoteScoreSql = sql<number>`coalesce((select sum(${votes.value})::int from ${votes} where ${votes.postId} = "posts"."id"), 0)`;
const totalCommentCountSql = sql<number>`coalesce((select count(*)::int from ${comments} where ${comments.postId} = "posts"."id" and ${comments.status} = 'PUBLISHED'), 0)`;
const hoursSinceSql = sql<number>`(extract(epoch from (now() - ${posts.createdAt})) / 3600.0)`;
const recentVoteScore6hSql = sql<number>`coalesce((select sum(${votes.value})::int from ${votes} where ${votes.postId} = "posts"."id" and ${votes.createdAt} > now() - interval '6 hours'), 0)`;
const recentVoteScore24hSql = sql<number>`coalesce((select sum(${votes.value})::int from ${votes} where ${votes.postId} = "posts"."id" and ${votes.createdAt} > now() - interval '24 hours'), 0)`;
const recentCommentCount6hSql = sql<number>`coalesce((select count(*)::int from ${comments} where ${comments.postId} = "posts"."id" and ${comments.status} = 'PUBLISHED' and ${comments.createdAt} > now() - interval '6 hours'), 0)`;
const recentCommentCount24hSql = sql<number>`coalesce((select count(*)::int from ${comments} where ${comments.postId} = "posts"."id" and ${comments.status} = 'PUBLISHED' and ${comments.createdAt} > now() - interval '24 hours'), 0)`;
const positiveVoteCountSql = sql<number>`coalesce((select count(*)::int from ${votes} where ${votes.postId} = "posts"."id" and ${votes.value} = 1), 0)`;
const negativeVoteCountSql = sql<number>`coalesce((select count(*)::int from ${votes} where ${votes.postId} = "posts"."id" and ${votes.value} = -1), 0)`;
const recentQualitySql = sql<number>`ln(greatest(1.0, ${totalVoteScoreSql} + (${totalCommentCountSql} * 2.0) + 1.0)) * 8.0`;
const momentum6hSql = sql<number>`(${recentVoteScore6hSql} * 4.5 + ${recentCommentCount6hSql} * 8.0)`;
const momentum24hSql = sql<number>`(${recentVoteScore24hSql} * 2.0 + ${recentCommentCount24hSql} * 3.5)`;
const controversySql = sql<number>`(least(${positiveVoteCountSql}, ${negativeVoteCountSql}) * 3.0 / greatest(2.0, ${positiveVoteCountSql} + ${negativeVoteCountSql}))`;

/**
 * Social affinity between the viewer and a post's author.
 *
 * Expressed as a multiplier rather than a flat bonus so it composes with any
 * ranking scale: the gravity-decayed trending score and the log-scaled viral
 * score differ by an order of magnitude, and an additive constant tuned for one
 * would either vanish or dominate in the other. A multiplier keeps "friends
 * rank above strangers, all else equal" true in both.
 *
 * Anonymous posts have no author id, so they are naturally unaffected — a
 * confession can never be boosted by who wrote it.
 */
function followAffinityMultiplierSql(viewerProfileId?: string | null) {
  if (!viewerProfileId) return sql<number>`1.0`;
  return sql<number>`(case
		when exists(
			select 1 from ${follows}
			where ${follows.followerId} = ${viewerProfileId}
				and ${follows.followingId} = ${posts.authorId}
				and ${follows.isMutual} = true
		) then 1.75
		when exists(
			select 1 from ${follows}
			where ${follows.followerId} = ${viewerProfileId}
				and ${follows.followingId} = ${posts.authorId}
		) then 1.4
		else 1.0
	end)`;
}

// Momentum-weighted trending: recent interaction velocity decays with post age and follow affinity.
const baseTrendingScoreSql = sql<number>`(
  (
    (${momentum6hSql} * 1.4)
    + (${momentum24hSql} * 0.9)
    + ${recentQualitySql}
  )
  / power(${hoursSinceSql} + 2.0, 0.74)
)`;
function getTrendingScoreSql(viewerProfileId?: string | null) {
  return sql<number>`(${baseTrendingScoreSql} * ${followAffinityMultiplierSql(viewerProfileId)})`;
}

// 🌶️ Confessions spicy ranking: discussion velocity + measured vote disagreement + freshness.
const spicyScoreSql = sql<number>`(
  (
    (${recentCommentCount6hSql} * 8.0)
    + (${recentCommentCount24hSql} * 3.0)
    + (${recentVoteScore6hSql} * 1.5)
    + (${controversySql} * 20.0)
    + 1.0
  )
  / power(${hoursSinceSql} + 1.5, 1.12)
  + case when ${posts.type} = 'CONFESSION' then 18.0 else 0.0 end
)`;
const baseViralScoreSql = sql<number>`(
  (
    (${momentum6hSql} * 1.6)
    + (${momentum24hSql} * 0.9)
    + (${recentQualitySql} * 1.15)
    + 2.0
  )
  / power(${hoursSinceSql} + 0.7, 1.2)
  + case when ${posts.scope} in ('INDIA', 'GLOBAL') then 8.0 else 0.0 end
  + case when ${posts.type} in ('POLL', 'QUESTION', 'CONFESSION', 'MEME') then 5.0 else 0.0 end
)`;
function getViralScoreSql(viewerProfileId?: string | null) {
  return sql<number>`(${baseViralScoreSql} * ${followAffinityMultiplierSql(viewerProfileId)})`;
}

function getForYouScoreSql(
  userInstitutionId?: string | null,
  seenIds?: string[],
  viewerProfileId?: string | null,
  affinity?: ViewerAffinity | null
) {
  return getPhoenixValueScoreSql(viewerProfileId, userInstitutionId, seenIds, affinity);
}

export function normalizeApiFeedSort(value?: string | null): ApiFeedSort {
  if (value === "top") return "trending";
  if (
    value === "for_you" ||
    value === "reels" ||
    value === "latest" ||
    value === "trending" ||
    value === "viral" ||
    value === "memes" ||
    value === "spicy" ||
    value === "top_voted" ||
    value === "most_discussed" ||
    value === "random"
  ) {
    return value;
  }
  return "latest";
}

export function getFeedOrderBy(
  sort: ApiFeedSort,
  userInstitutionId?: string | null,
  seenIds?: string[],
  viewerProfileId?: string | null,
  boosts: ActiveBoost[] = [],
  seed?: number,
  affinity?: ViewerAffinity | null
) {
  const orderClauses: (SQL | ReturnType<typeof desc> | ReturnType<typeof asc>)[] = [];

  // ── Editorial tier ──
  // Sorted ahead of every other clause, including the campus-locality
  // tiebreak. This is what makes promotion real: ranking scores span four
  // orders of magnitude, so multiplying a decayed score can never lift an old
  // or quiet post to the top. A tier can.
  //
  // Applies to `latest` too — a pinned campus announcement belongs at the top
  // of the chronological feed — but never to `random`, where a guaranteed
  // first result would stop it being random.
  //
  // Costs nothing when only nudges are live: the expression is omitted
  // entirely rather than evaluating to the same constant for every row.
  const tierSql = sort === "random" ? null : buildBoostTierSql(boosts);
  if (tierSql) {
    orderClauses.push(desc(tierSql));
  }

  // Keep sorting deterministic and stable across pagination
  if (userInstitutionId && sort === "for_you") {
    orderClauses.push(
      desc(sql<number>`(case when ${posts.institutionId} = ${userInstitutionId} then 1 else 0 end)`)
    );
  }

  // ── Editorial weighting ──
  // Multiplies whichever score the chosen sort produces, so one control works
  // across for_you, trending, viral and spicy without per-sort tuning.
  // `latest` and `random` are left alone: a curated "latest" is a lie, and a
  // weighted "random" is not random.
  const boostSql = buildBoostMultiplierSql(boosts);
  const weighted = (score: SQL<number>): SQL<number> =>
    boostSql ? (sql<number>`(${score} * ${boostSql})` as SQL<number>) : score;

  switch (sort) {
    case "reels":
      orderClauses.push(
        desc(weighted(getAddictiveReelsScoreSql(viewerProfileId, userInstitutionId, seenIds)))
      );
      break;
    case "top_voted":
      orderClauses.push(desc(weighted(voteScoreSql)));
      break;
    case "most_discussed":
      orderClauses.push(desc(weighted(commentCountSql)));
      break;
    case "trending":
      orderClauses.push(desc(weighted(getTrendingScoreSql(viewerProfileId))));
      break;
    case "spicy":
      orderClauses.push(desc(weighted(spicyScoreSql)));
      break;
    case "viral":
      orderClauses.push(desc(weighted(getViralScoreSql(viewerProfileId))));
      break;
    case "random":
      orderClauses.push(seed === undefined ? sql`random()` : sql`hashtextextended(${posts.id}, ${seed})`);
      return orderClauses;
    case "for_you": {
      const forYouScore = getForYouScoreSql(userInstitutionId, seenIds, viewerProfileId, affinity);
      orderClauses.push(desc(weighted(forYouScore)));
      break;
    }
    default:
      break;
  }

  orderClauses.push(desc(posts.createdAt), asc(posts.id));
  return orderClauses;
}

type HydratedFeedPost = Awaited<ReturnType<typeof resolveFeedPage>>[number];

/**
 * Ranked sorts evaluate several correlated subqueries per row, so scoring the
 * whole posts table made For You / Trending take 4-10s and time out on cold
 * workers. They now rank a bounded pool of the newest matching posts, plus any
 * editorially boosted posts so promotion still works on older content.
 */
const RANKED_CANDIDATE_POOL = 400;
/**
 * Hard ceiling on the pool. Deep pages used to grow it with the offset, which
 * made every ranked subquery scan more rows the further a viewer scrolled.
 */
const MAX_RANKED_CANDIDATE_POOL = 600;

/**
 * 4x headroom keeps ranking meaningful, but never past the ceiling. A page
 * that ends beyond the ceiling still gets a pool just large enough to fill
 * it, so deep pagination never comes back empty.
 */
function candidatePoolSize(options: { limit: number; offset: number }): number {
  const pageEnd = options.offset + options.limit;
  return Math.min(
    Math.max(RANKED_CANDIDATE_POOL, options.offset + options.limit * 4),
    Math.max(MAX_RANKED_CANDIDATE_POOL, pageEnd)
  );
}

async function narrowToCandidatePool(
  options: { conditions: SQL[]; sort: ApiFeedSort; limit: number; offset: number },
  boosts: ActiveBoost[]
): Promise<SQL | undefined> {
  const base = and(...options.conditions);
  if (options.sort === "latest" || options.sort === "random") return base;

  const poolSize = candidatePoolSize(options);
  const recent = await getDb()
    .select({ id: posts.id })
    .from(posts)
    .where(base)
    .orderBy(desc(posts.createdAt))
    .limit(poolSize);

  const boostedPostIds = boosts
    .filter((boost) => boost.targetType === "POST" && /^[a-zA-Z0-9_-]+$/.test(boost.targetId))
    .map((boost) => boost.targetId);
  const candidateIds = [...recent.map((row) => row.id), ...boostedPostIds];
  if (candidateIds.length === 0) return undefined;

  return and(base, inArray(posts.id, Array.from(new Set(candidateIds))));
}

/**
 * v3 page ids, or null to rank with v2 instead: the stats table is missing
 * (remembered for a few minutes) or the v3 query failed for any reason.
 */
async function selectV3Ids(
  options: Parameters<typeof resolveFeedPage>[0],
  boosts: ActiveBoost[]
): Promise<string[] | null> {
  if (isEngagementStatsUnavailable()) return null;
  try {
    return await selectV3PageIds({
      base: and(...options.conditions),
      poolSize: candidatePoolSize(options),
      offset: options.offset,
      limit: options.limit,
      boosts,
      viewerProfileId: options.viewerProfileId,
      viewerInstitutionId: options.viewerCampusId ?? options.userInstitutionId,
      affinity: options.affinity,
      mode: options.sort === "reels" ? "reels" : "feed",
    });
  } catch (error) {
    if (!noteStatsError(error)) console.error("[feed] ranking v3 failed, using v2:", error);
    return null;
  }
}

function hydrateFeedPosts(ids: string[], viewerProfileId?: string | null) {
  const options = { viewerProfileId };
  return getDb().query.posts.findMany({
    where: inArray(posts.id, ids),
    with: {
      author: {
        columns: {
          id: true,
          username: true,
          displayName: true,
          avatarUrl: true,
          points: true,
          role: true,
          isCollegeVerified: true,
          // Plus / Pro flair (activePlan() decides whether it is still in force).
          plan: true,
          planExpiresAt: true,
        },
      },
      institution: {
        columns: {
          id: true,
          name: true,
          slug: true,
          logoUrl: true,
          countryCode: true,
        },
      },
      community: {
        columns: {
          id: true,
          name: true,
          avatarUrl: true,
        },
      },
      // Totals come from the id query's aggregates; only the viewer's own vote
      // is needed here, so popular posts don't drag every vote row along.
      votes: options.viewerProfileId
        ? { where: eq(votes.userId, options.viewerProfileId) }
        : { where: sql`false` },
      comments: {
        where: eq(comments.status, "PUBLISHED"),
        orderBy: [desc(comments.createdAt)],
        limit: 2,
        with: {
          author: {
            columns: {
              id: true,
              username: true,
              displayName: true,
              avatarUrl: true,
              points: true,
            },
          },
        },
      },
      // Per-option totals and the viewer's own pick are aggregated in SQL;
      // loading every poll_votes row only to count it scaled with poll size.
      // poll_votes is referenced by a raw alias: inside nested-relation extras
      // Drizzle rewrites every column interpolation to the relation's alias.
      pollOptions: {
        columns: { id: true, text: true },
        extras: (option, { sql: rawSql }) => ({
          votesCount: rawSql<number>`(select count(*)::int from poll_votes pv where pv.option_id = ${option.id})`.as(
            "votes_count"
          ),
          userVoted: (options.viewerProfileId
            ? rawSql<boolean>`exists(select 1 from poll_votes pv where pv.option_id = ${option.id} and pv.user_id = ${options.viewerProfileId})`
            : rawSql<boolean>`false`
          ).as("user_voted"),
        }),
      },
    },
  });
}

type FeedCountRow = { id: string; commentCount: number; voteScore: number };

/** Attach SQL-aggregated counts and restore the ranked order. */
function assembleFeedPage(
  ids: string[],
  countRows: FeedCountRow[],
  hydrated: Awaited<ReturnType<typeof hydrateFeedPosts>>,
  boostedIds: Set<string> = new Set()
) {
  const countsMap = new Map(countRows.map((r) => [r.id, { commentCount: r.commentCount, voteScore: r.voteScore }]));
  const byId = new Map(
    hydrated.map((post) => {
      const dbCounts = countsMap.get(post.id);
      const computedVoteScore = post.votes?.reduce((acc, v) => acc + (v?.value || 0), 0) || 0;
      return [
        post.id,
        {
          ...post,
          /** A Pro member's weekly boost is live on this post: the card says "Boosted". */
          boosted: boostedIds.has(post.id),
          _counts: {
            commentCount: dbCounts?.commentCount ?? (post.comments?.length || 0),
            voteScore:
              dbCounts !== undefined
                ? Math.max(Number(dbCounts.voteScore || 0), computedVoteScore)
                : computedVoteScore,
          },
        },
      ];
    })
  );
  return ids.map((postId) => byId.get(postId)).filter((post): post is NonNullable<typeof post> => Boolean(post));
}

/**
 * Two-phase feed resolution: select the page's post IDs with full SQL
 * ordering flexibility (aggregates, time decay, seen post demotion),
 * then hydrate relations via the relational query builder and restore order in JS.
 */
export async function resolveFeedPage(options: {
  conditions: SQL[];
  sort: ApiFeedSort;
  limit: number;
  offset: number;
  userInstitutionId?: string | null;
  seenIds?: string[];
  viewerProfileId?: string | null;
  /** Stable seed for deterministic Random pagination. */
  seed?: number;
  /** Viewer's campus, for narrowing INSTITUTION-scoped editorial boosts. */
  viewerInstitutionId?: string | null;
  /** Learned viewer preferences for the For You ranker. */
  affinity?: ViewerAffinity | null;
  /** "v3" ranks for_you / reels with the value model (falls back to v2 on any failure). */
  rankingVersion?: "v2" | "v3";
  /** Viewer's own campus even on the GLOBAL scope; v3 uses it for traffic tiers. */
  viewerCampusId?: string | null;
}) {
  const db = getDb();

  // Redis-backed and request-memoized; adds no database round trip on the hot
  // path, and degrades to an unboosted feed if the cache and table are both
  // unreachable.
  const boosts = applicableBoosts(
    await loadActiveBoosts(),
    options.viewerInstitutionId ?? options.userInstitutionId
  );

  const v3Ids =
    options.rankingVersion === "v3" && (options.sort === "for_you" || options.sort === "reels")
      ? await selectV3Ids(options, boosts)
      : null;
  if (v3Ids) {
    if (v3Ids.length === 0) return [];
    const [countRows, hydrated] = await Promise.all([
      db
        .select({ id: posts.id, commentCount: commentCountSql, voteScore: voteScoreSql })
        .from(posts)
        .where(inArray(posts.id, v3Ids)),
      hydrateFeedPosts(v3Ids, options.viewerProfileId),
    ]);
    // Already diversified (author, type, community, hashtag) across the whole pool.
    return assembleFeedPage(v3Ids, countRows, hydrated, paidBoostPostIds(boosts));
  }

  const where = await narrowToCandidatePool(options, boosts);
  if (!where) return [];

  const idRows = await db
    .select({
      id: posts.id,
      commentCount: commentCountSql,
      voteScore: voteScoreSql,
    })
    .from(posts)
    .where(where)
    .orderBy(
      ...getFeedOrderBy(
        options.sort,
        options.userInstitutionId,
        options.seenIds,
        options.viewerProfileId,
        boosts,
        options.seed,
        options.affinity
      )
    )
    .limit(options.limit)
    .offset(options.offset);

  const ids = idRows.map((row) => row.id);
  if (ids.length === 0) return [];

  const hydrated = await hydrateFeedPosts(ids, options.viewerProfileId);
  const rawPosts = assembleFeedPage(ids, idRows, hydrated, paidBoostPostIds(boosts));

  // 🎨 Apply VMRanker / DPP Author Diversity Reranking on for_you and trending feeds
  if (options.sort === "for_you" || options.sort === "trending") {
    return applyAuthorDiversityReranking(rawPosts, { limit: options.limit });
  }

  return rawPosts;
}

/**
 * Batch-resolve repost originals and format hydrated posts into the
 * JSON contract consumed by the client feed hooks.
 */
/**
 * Anonymous posts must never carry their author relation past this boundary —
 * the client only receives the pseudonym handle.
 */
function stripAuthorForAnonymity<
  T extends { isAnonymous: boolean; pseudonym?: string | null; author?: unknown; type?: string | null },
>(post: T): Omit<T, "author"> {
  if (hidesAuthor(post)) {
    // Confessions are anonymous whatever their flag says: a repost of a
    // confession is stored with the reposter's name, and older rows can be named.
    const rest = stripHiddenAuthor(post) as Partial<Record<"author", unknown>>;
    delete rest.author;
    return rest as Omit<T, "author">;
  }
  return post;
}

type PollOptionInput = {
  id: string;
  text: string;
  /** Pre-aggregated in SQL by `resolveFeedPage`. */
  votesCount?: number | string | null;
  userVoted?: boolean | null;
  /** Raw vote rows, still passed by search and related-posts callers. */
  votes?: Array<{ userId?: string | null } | null> | null;
};

/**
 * Shape poll options for the client. Accepts either SQL-aggregated options
 * (`votesCount` / `userVoted`) or options carrying their raw vote rows.
 */
export function formatPollOptions(
  options: PollOptionInput[] | null | undefined,
  viewerProfileId?: string | null
) {
  const pollOptions = options?.map((opt) => {
    if (opt.votesCount !== undefined && opt.votesCount !== null) {
      return {
        id: opt.id,
        text: opt.text,
        votesCount: Number(opt.votesCount) || 0,
        userVoted: Boolean(viewerProfileId) && Boolean(opt.userVoted),
      };
    }
    const optVotesList = opt.votes || [];
    return {
      id: opt.id,
      text: opt.text,
      votesCount: optVotesList.length,
      userVoted: optVotesList.some((v) => v?.userId === viewerProfileId),
    };
  });

  return {
    pollOptions,
    hasVotedPoll: pollOptions?.some((opt) => opt.userVoted) || false,
    totalPollVotes: pollOptions?.reduce((acc, opt) => acc + opt.votesCount, 0) || 0,
  };
}

export async function formatApiFeedPosts(rawFeed: HydratedFeedPost[], viewerProfileId?: string | null) {
  const db = getDb();

  const repostOfIds = Array.from(
    new Set(rawFeed.map((p) => p.repostOfId).filter((id): id is string => Boolean(id)))
  );

  const postIds = rawFeed.map((p) => p.id);
  const externalPostsMap = new Map<string, ExternalPostInfo>();
  const repostedPostsMap = new Map<string, HydratedFeedPost>();

  // Concurrently fetch external posts, reposted posts, and followed social context
  const [extPosts, repostedPosts, socialContextMap] = await Promise.all([
    postIds.length > 0
      ? db.query.externalPosts
          .findMany({
            where: inArray(externalPosts.postId, postIds),
            with: {
              media: {
                orderBy: (media, { asc }) => [asc(media.position)],
              },
            },
          })
          .catch((e) => {
            console.error("Error fetching external posts:", e);
            return [];
          })
      : Promise.resolve([]),

    repostOfIds.length > 0
      ? db.query.posts
          .findMany({
            // A post that was taken down, or whose club went private, is not quoted any more.
            where: and(inArray(posts.id, repostOfIds), eq(posts.status, "PUBLISHED"), communityPostVisibleSql(viewerProfileId, "direct")),
            with: {
              author: {
                columns: {
                  id: true,
                  username: true,
                  displayName: true,
                  avatarUrl: true,
                  points: true,
                  role: true,
                  isCollegeVerified: true,
                },
              },
              institution: {
                columns: {
                  id: true,
                  name: true,
                  slug: true,
                  logoUrl: true,
                  countryCode: true,
                },
              },
            },
          })
          .catch((e) => {
            console.error("Error fetching reposted posts:", e);
            return [];
          })
      : Promise.resolve([]),

    viewerProfileId && postIds.length > 0
      ? loadFollowedPostActivity({ viewerProfileId, postIds }).catch((e) => {
          console.error("Error loading followed post activity:", e);
          return new Map();
        })
      : Promise.resolve(new Map()),
  ]);

  for (const ep of extPosts) {
    externalPostsMap.set(ep.postId, {
      id: ep.id,
      source: ep.source,
      externalId: ep.externalId,
      subreddit: ep.subreddit,
      externalAuthor: ep.externalAuthor,
      permalink: ep.permalink,
      canonicalUrl: ep.canonicalUrl,
      score: ep.score,
      commentCount: ep.commentCount,
      contentType: ep.contentType,
      media: ep.media.map((m) => ({
        id: m.id,
        mediaType: m.mediaType,
        mediaUrl: m.mediaUrl,
        previewUrl: m.previewUrl,
        thumbnailUrl: m.thumbnailUrl,
        hlsUrl: m.hlsUrl,
        dashUrl: m.dashUrl,
        width: m.width,
        height: m.height,
        duration: m.duration,
        isGif: m.isGif,
        position: m.position,
      })),
    });
  }

  for (const p of repostedPosts) {
    repostedPostsMap.set(p.id, p as HydratedFeedPost);
  }

  return rawFeed.map((post) => {
    const votesList = post.votes || [];
    const commentsList = post.comments || [];
    const counts = (post as any)._counts;
    const votesListSum = votesList.reduce((acc, vote) => acc + (vote?.value || 0), 0);
    const userVoteObj = votesList.find((v) => v?.userId === viewerProfileId);
    const userVote = userVoteObj ? userVoteObj.value : 0;
    const rawVoteScore =
      counts?.voteScore !== undefined && counts?.voteScore !== null ? Number(counts.voteScore) : undefined;
    let votesCount = rawVoteScore !== undefined ? Math.max(rawVoteScore, votesListSum) : votesListSum;
    if (userVote === 1 && votesCount < 1) {
      votesCount = 1;
    }
    const rawCommentCount =
      counts?.commentCount !== undefined && counts?.commentCount !== null
        ? Number(counts.commentCount)
        : undefined;
    const commentsCount =
      rawCommentCount !== undefined ? Math.max(rawCommentCount, commentsList.length) : commentsList.length;

    const { pollOptions: formattedPollOptions, hasVotedPoll, totalPollVotes } = formatPollOptions(
      post.pollOptions,
      viewerProfileId
    );
    const repostOf = post.repostOfId ? repostedPostsMap.get(post.repostOfId) || null : null;
    const safeRepostOf = repostOf ? stripAuthorForAnonymity(repostOf) : null;

    // Social context: Activity by followed users, strictly suppressed for anonymous posts
    const anonymousItem = hidesAuthor(post);
    const socialContext = anonymousItem ? null : socialContextMap.get(post.id) || null;

    const publishedComments = commentsList.filter((c) => c && c.status === "PUBLISHED");
    let topComment: {
      id: string;
      body: string;
      createdAt: Date | string;
      isAnonymous: boolean;
      pseudonym?: string | null;
      author?: {
        id?: string;
        username?: string | null;
        displayName?: string | null;
        avatarUrl?: string | null;
        points?: number | null;
      } | null;
    } | null = null;

    if (publishedComments.length > 0) {
      const c = publishedComments[0];
      topComment = {
        id: c.id,
        body: c.body,
        createdAt: c.createdAt,
        pseudonym: isConfession(post) ? null : c.pseudonym,
        // On a confession, a named top comment could be the confessor replying
        // to their own post, so the preview never names a commenter there.
        isAnonymous: c.isAnonymous || isConfession(post),
        author:
          c.isAnonymous || isConfession(post) || !c.author
            ? null
            : {
                id: c.author.id,
                username: c.author.username,
                displayName: c.author.displayName,
                avatarUrl: c.author.avatarUrl,
                points: c.author.points,
              },
      };
    }

    return {
      ...stripAuthorForAnonymity(post),
      externalPost: externalPostsMap.get(post.id) || null,
      repostOf: safeRepostOf,
      socialContext,
      votesCount,
      commentsCount,
      userVote,
      topComment,
      pollOptions: formattedPollOptions,
      hasVotedPoll,
      totalPollVotes,
      votes: undefined,
      comments: undefined,
    };
  });
}

export function sortFeedPosts<
  T extends {
    id: string;
    authorId?: string | null;
    createdAt: Date | string;
    votesCount: number;
    commentsCount: number;
    institutionId: string;
  },
>(
  items: T[],
  sort: string | null,
  userInstitutionId?: string,
  options?: {
    followingIds?: string[] | Set<string>;
    friendIds?: string[] | Set<string>;
  }
): T[] {
  const sorted = [...items];
  const followingSet = options?.followingIds
    ? options.followingIds instanceof Set
      ? options.followingIds
      : new Set(options.followingIds)
    : null;
  const friendSet = options?.friendIds
    ? options.friendIds instanceof Set
      ? options.friendIds
      : new Set(options.friendIds)
    : null;

  switch (sort) {
    case "latest":
      return sorted.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    case "trending":
      return sorted.sort((a, b) => {
        const scoreA = a.votesCount + a.commentsCount * 2;
        const scoreB = b.votesCount + b.commentsCount * 2;
        if (scoreB !== scoreA) return scoreB - scoreA;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

    case "top_voted":
      return sorted.sort((a, b) => {
        if (b.votesCount !== a.votesCount) return b.votesCount - a.votesCount;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

    case "most_discussed":
    case "discussed":
      return sorted.sort((a, b) => {
        if (b.commentsCount !== a.commentsCount) return b.commentsCount - a.commentsCount;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

    case "reels":
      return sorted.sort((a, b) => {
        const hoursA = Math.max(0, (Date.now() - new Date(a.createdAt).getTime()) / (3600 * 1000));
        const hoursB = Math.max(0, (Date.now() - new Date(b.createdAt).getTime()) / (3600 * 1000));
        const campusBonusA = userInstitutionId && a.institutionId === userInstitutionId ? 25 : 0;
        const campusBonusB = userInstitutionId && b.institutionId === userInstitutionId ? 25 : 0;
        const scoreA = (a.votesCount * 4 + a.commentsCount * 5 + campusBonusA) / (hoursA + 1) ** 0.75;
        const scoreB = (b.votesCount * 4 + b.commentsCount * 5 + campusBonusB) / (hoursB + 1) ** 0.75;
        if (scoreB !== scoreA) return scoreB - scoreA;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    default:
      return sorted.sort((a, b) => {
        const hoursA = Math.max(0, (Date.now() - new Date(a.createdAt).getTime()) / (3600 * 1000));
        const hoursB = Math.max(0, (Date.now() - new Date(b.createdAt).getTime()) / (3600 * 1000));
        const decayA = RANKING_WEIGHTS.freshness / (hoursA + 1.2) ** RANKING_WEIGHTS.freshnessHalfLifePower;
        const decayB = RANKING_WEIGHTS.freshness / (hoursB + 1.2) ** RANKING_WEIGHTS.freshnessHalfLifePower;
        const campusBonusA = userInstitutionId && a.institutionId === userInstitutionId ? RANKING_WEIGHTS.campusAffinity : 0;
        const campusBonusB = userInstitutionId && b.institutionId === userInstitutionId ? RANKING_WEIGHTS.campusAffinity : 0;

        // Follow & Friends boosts (mutual friends vs following)
        const followBonusA =
          a.authorId && friendSet?.has(a.authorId)
            ? RANKING_WEIGHTS.friendAffinity
            : a.authorId && followingSet?.has(a.authorId)
              ? RANKING_WEIGHTS.socialAffinity
              : 0;
        const followBonusB =
          b.authorId && friendSet?.has(b.authorId)
            ? RANKING_WEIGHTS.friendAffinity
            : b.authorId && followingSet?.has(b.authorId)
              ? RANKING_WEIGHTS.socialAffinity
              : 0;

        const scoreA =
          campusBonusA +
          followBonusA +
          decayA +
          a.votesCount * RANKING_WEIGHTS.interactionProbability +
          a.commentsCount * RANKING_WEIGHTS.conversationProbability;
        const scoreB =
          campusBonusB +
          followBonusB +
          decayB +
          b.votesCount * RANKING_WEIGHTS.interactionProbability +
          b.commentsCount * RANKING_WEIGHTS.conversationProbability;

        if (scoreB !== scoreA) return scoreB - scoreA;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }
}
