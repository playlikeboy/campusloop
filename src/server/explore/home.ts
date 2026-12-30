import { and, asc, desc, eq, gte, inArray, ne, notExists, type SQL, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { academicResources, communities, communityMembers, events, institutions, posts, userProfiles } from "@/server/db/schema";
import { notAiAuthor } from "@/server/ai-buddy/sql";
import { publicAuthorLabel, stripHiddenAuthor } from "@/lib/content/confession-privacy";
import { countHashtags, onePerAuthor, rankByTrend, rankStudyMaterial } from "@/lib/explore/ranking";
import type { ExploreHome, ExploreScope } from "./types";
import { featuredGames } from "@/server/games/catalog";
import { getCampusStats } from "@/server/growth/campus-stats";
import { IsolateCache } from "@/server/platform/isolate-cache";
import { getShowSeededPosts } from "@/server/platform/platform-config";
import { communityPostVisibleSql } from "@/server/posts/post-visibility";
import { cleanSnippet, getCollegeShortName } from "@/lib/utils";
import { VIEWER_INSTITUTION_SLUG } from "@/server/auth/viewer";

const DAY_MS = 86_400_000;

export interface ExploreViewer {
  profileId: string;
  institutionId: string | null;
  institutionName: string | null;
  institutionSlug: string | null;
  branch: string | null;
  interests: string[];
}

// One minute per (viewer, scope). Explore is a discovery surface: a minute-old
// list is fine, and it keeps pull-to-refresh and tab switches off the database.
const homeCache = new IsolateCache<ExploreHome>(60_000, 300);

export function clearExploreCache() {
  homeCache.clear();
}

const voteCount = sql<number>`(select count(*)::int from votes v where v.post_id = ${posts.id} and v.value > 0)`;
const commentCount = sql<number>`(select count(*)::int from comments c where c.post_id = ${posts.id} and c.status = 'PUBLISHED')`;

/**
 * Everything the Explore page shows, in one round of parallel queries.
 * AI persona content and seeded demo content are left out the same way the
 * feed and trending do it (`notAiAuthor`, `is_seeded` unless the platform
 * shows seeded posts). Confessions never carry an author: no author column is
 * selected, and each row still passes through `stripHiddenAuthor`.
 */
export async function loadExploreHome(
  viewer: ExploreViewer | null,
  requestedScope: ExploreScope,
  options: { fresh?: boolean; now?: Date } = {}
): Promise<ExploreHome> {
  const now = options.now ?? new Date();
  const hasCampus = Boolean(viewer?.institutionId && viewer.institutionSlug !== VIEWER_INSTITUTION_SLUG);
  const scope: ExploreScope = hasCampus && requestedScope === "CAMPUS" ? "CAMPUS" : "INDIA";
  const institutionId = hasCampus ? (viewer?.institutionId ?? null) : null;

  const key = `${viewer?.profileId ?? "anon"}|${scope}`;
  const hit = options.fresh ? undefined : homeCache.get(key);
  if (hit) return hit;

  const db = getDb();
  const showSeeded = await getShowSeededPosts();
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
  const twoWeeksAgo = new Date(now.getTime() - 14 * DAY_MS);

  const realPost: SQL[] = [eq(posts.status, "PUBLISHED"), notAiAuthor(posts.authorId)];
  if (!showSeeded) realPost.push(eq(posts.isSeeded, false));
  const inScope: SQL =
    scope === "CAMPUS" && institutionId
      ? eq(posts.institutionId, institutionId)
      : inArray(posts.scope, ["INDIA", "GLOBAL"]);
  const visible = communityPostVisibleSql(viewer?.profileId ?? null);

  // No author column is selected for confessions.
  const confessions = (where: SQL) =>
    db
      .select({
        id: posts.id,
        body: posts.body,
        type: posts.type,
        isAnonymous: posts.isAnonymous,
        createdAt: posts.createdAt,
        votes: voteCount,
        comments: commentCount,
      })
      .from(posts)
      .where(and(...realPost, visible, eq(posts.type, "CONFESSION"), gte(posts.createdAt, weekAgo), where))
      .orderBy(desc(posts.createdAt))
      .limit(60)
      .catch(() => []);

  const realUploader = sql`not exists (select 1 from user_profiles u where u.id = ${academicResources.uploaderId} and (u.is_ai${showSeeded ? sql`` : sql` or u.is_seeded`}))`;

  const [
    campus,
    hotRows,
    tagRows,
    weekPosts,
    joinedThisWeek,
    eventRows,
    upcomingCount,
    communityRows,
    studyRows,
    collegeRows,
    campusConfessions,
    indiaConfessions,
  ] = await Promise.all([
    institutionId ? getCampusStats(institutionId, now).catch(() => null) : Promise.resolve(null),

    db
      .select({
        id: posts.id,
        title: posts.title,
        body: posts.body,
        type: posts.type,
        isAnonymous: posts.isAnonymous,
        pseudonym: posts.pseudonym,
        createdAt: posts.createdAt,
        authorUsername: userProfiles.username,
        authorDisplayName: userProfiles.displayName,
        authorAvatarUrl: userProfiles.avatarUrl,
        collegeName: institutions.name,
        votes: voteCount,
        comments: commentCount,
      })
      .from(posts)
      .leftJoin(userProfiles, eq(posts.authorId, userProfiles.id))
      .innerJoin(institutions, eq(posts.institutionId, institutions.id))
      .where(
        and(
          ...realPost,
          inScope,
          visible,
          gte(posts.createdAt, weekAgo),
          ne(posts.type, "CONFESSION"),
          sql`${posts.repostOfId} is null`
        )
      )
      .orderBy(desc(posts.createdAt))
      .limit(80)
      .catch(() => []),

    db
      // Who wrote it is only counted here; it never leaves the server.
      .select({ body: posts.body, who: sql<string>`coalesce(${posts.authorId}, ${posts.id})` })
      .from(posts)
      .where(and(...realPost, inScope, visible, gte(posts.createdAt, twoWeeksAgo)))
      .orderBy(desc(posts.createdAt))
      .limit(400)
      .catch(() => []),

    db
      .select({ n: sql<number>`count(*)::int` })
      .from(posts)
      .where(and(...realPost, inScope, gte(posts.createdAt, weekAgo)))
      .then((r) => Number(r[0]?.n ?? 0))
      .catch(() => 0),

    scope === "INDIA"
      ? db
          .select({ n: sql<number>`count(*)::int` })
          .from(userProfiles)
          .where(
            and(
              eq(userProfiles.status, "ACTIVE"),
              eq(userProfiles.isAi, false),
              eq(userProfiles.isSeeded, false),
              gte(userProfiles.createdAt, weekAgo)
            )
          )
          .then((r) => Number(r[0]?.n ?? 0))
          .catch(() => 0)
      : Promise.resolve(0),

    db
      .select({
        id: events.id,
        slug: events.slug,
        title: events.title,
        clubName: events.clubName,
        mode: events.mode,
        venue: events.venue,
        startDate: events.startDate,
        endDate: events.endDate,
        bannerUrl: events.bannerUrl,
        entryFee: events.entryFee,
        institutionId: events.institutionId,
      })
      .from(events)
      .where(and(eq(events.status, "PUBLISHED"), eq(events.visibility, "PUBLIC"), gte(events.endDate, now)))
      // The viewer's own college first, then soonest.
      .orderBy(
        institutionId ? sql`(${events.institutionId} = ${institutionId}) desc` : asc(events.startDate),
        asc(events.startDate)
      )
      .limit(12)
      .catch(() => []),

    db
      .select({ n: sql<number>`count(*)::int` })
      .from(events)
      .where(
        and(
          eq(events.status, "PUBLISHED"),
          eq(events.visibility, "PUBLIC"),
          gte(events.endDate, now),
          scope === "CAMPUS" && institutionId ? eq(events.institutionId, institutionId) : undefined
        )
      )
      .then((r) => Number(r[0]?.n ?? 0))
      .catch(() => 0),

    db
      .select({
        id: communities.id,
        slug: communities.slug,
        name: communities.name,
        avatarUrl: communities.avatarUrl,
        category: communities.category,
        members: sql<number>`(select count(*)::int from community_members m where m.community_id = ${communities.id} and m.status = 'ACTIVE')`,
        postsThisWeek: sql<number>`(select count(*)::int from posts p where p.community_id = ${communities.id} and p.status = 'PUBLISHED' and p.created_at >= ${weekAgo})`,
      })
      .from(communities)
      .where(
        and(
          eq(communities.privacy, "PUBLIC"),
          viewer?.profileId
            ? notExists(
                db
                  .select({ one: sql`1` })
                  .from(communityMembers)
                  .where(
                    and(
                      eq(communityMembers.communityId, communities.id),
                      eq(communityMembers.userId, viewer.profileId)
                    )
                  )
              )
            : undefined
        )
      )
      .orderBy(desc(sql`7`), desc(sql`6`), desc(communities.points))
      .limit(24)
      .catch(() => []),

    db
      .select({
        id: academicResources.id,
        title: academicResources.title,
        subjectCode: academicResources.subjectCode,
        subjectName: academicResources.subjectName,
        branch: academicResources.branch,
        semester: academicResources.semester,
        resourceType: academicResources.resourceType,
        createdAt: academicResources.createdAt,
      })
      .from(academicResources)
      .where(
        and(
          realUploader,
          scope === "CAMPUS" && institutionId ? eq(academicResources.institutionId, institutionId) : undefined
        )
      )
      .orderBy(desc(academicResources.createdAt))
      .limit(40)
      .catch(() => []),

    db
      .select({
        id: institutions.id,
        slug: institutions.slug,
        name: institutions.name,
        logoUrl: institutions.logoUrl,
        postsThisWeek: sql<number>`count(*)::int`,
      })
      .from(posts)
      .innerJoin(institutions, eq(posts.institutionId, institutions.id))
      .where(and(...realPost, gte(posts.createdAt, weekAgo), ne(institutions.slug, VIEWER_INSTITUTION_SLUG)))
      .groupBy(institutions.id, institutions.slug, institutions.name, institutions.logoUrl)
      .orderBy(desc(sql`count(*)`))
      .limit(5)
      .catch(() => []),

    institutionId && scope === "CAMPUS" ? confessions(eq(posts.institutionId, institutionId)) : Promise.resolve([]),
    confessions(inArray(posts.scope, ["INDIA", "GLOBAL"])),
  ]);

  // Campus confessions only once the college is unlocked, as on /confessions.
  const confessionsScope: ExploreScope = scope === "CAMPUS" && campus?.unlocked ? "CAMPUS" : "INDIA";
  const confessionRows = confessionsScope === "CAMPUS" ? campusConfessions : indiaConfessions;

  const interests = new Set((viewer?.interests ?? []).map((i) => i.toLowerCase()));
  const interestHit = (category: string) => {
    const c = category.toLowerCase();
    for (const i of interests) if (c.includes(i) || i.includes(c.split(" ")[0] ?? "")) return 1;
    return 0;
  };

  const home: ExploreHome = {
    scope,
    viewer: {
      signedIn: Boolean(viewer),
      collegeName: hasCampus ? viewer?.institutionName ?? null : null,
      collegeShortName: hasCampus && viewer?.institutionName ? getCollegeShortName({ name: viewer.institutionName }) : null,
      branch: viewer?.branch ?? null,
    },
    week: {
      posts: weekPosts,
      students: scope === "CAMPUS" ? (campus?.students ?? 0) : joinedThisWeek,
      onlineNow: scope === "CAMPUS" ? (campus?.onlineNow ?? null) : null,
      upcomingEvents: upcomingCount,
    },
    tags: countHashtags(
      tagRows,
      10
    ),
    hotPosts: onePerAuthor(
      rankByTrend(
        hotRows.map((r) => ({ ...r, votes: Number(r.votes), comments: Number(r.comments) })),
        hotRows.length,
        now
      )
    ).slice(0, 5).map((r) => {
      const safe = stripHiddenAuthor({
        ...r,
        author: r.authorUsername ? { username: r.authorUsername, displayName: r.authorDisplayName, avatarUrl: r.authorAvatarUrl } : null,
      });
      return {
        id: r.id,
        snippet: cleanSnippet(r.title || r.body, 160),
        type: r.type,
        createdAt: r.createdAt.toISOString(),
        votes: r.votes,
        comments: r.comments,
        authorLabel: publicAuthorLabel(safe),
        author: safe.author ? { username: safe.author.username, avatarUrl: safe.author.avatarUrl ?? null } : null,
        collegeName: scope === "INDIA" && r.collegeName ? getCollegeShortName({ name: r.collegeName }) : null,
      };
    }),
    confessionsScope,
    confessions: rankByTrend(
      confessionRows.map((r) => stripHiddenAuthor({ ...r, votes: Number(r.votes), comments: Number(r.comments) })),
      3,
      now
    ).map((r) => ({
      id: r.id,
      snippet: cleanSnippet(r.body, 200),
      createdAt: r.createdAt.toISOString(),
      votes: r.votes,
      comments: r.comments,
    })),
    events: eventRows.slice(0, 10).map((e) => ({
      id: e.id,
      slug: e.slug,
      title: e.title,
      clubName: e.clubName,
      mode: e.mode,
      venue: e.venue,
      startDate: e.startDate.toISOString(),
      endDate: e.endDate.toISOString(),
      listedAt: now.toISOString(),
      bannerUrl: e.bannerUrl,
      entryFee: e.entryFee,
      atYourCollege: Boolean(institutionId && e.institutionId === institutionId),
    })),
    communities: communityRows
      .map((c) => ({ ...c, members: Number(c.members), postsThisWeek: Number(c.postsThisWeek) }))
      .sort((a, b) => interestHit(b.category) - interestHit(a.category) || b.postsThisWeek - a.postsThisWeek || b.members - a.members)
      .slice(0, 8)
      .map(({ id, slug, name, avatarUrl, category, members, postsThisWeek }) => ({
        id,
        slug,
        name,
        avatarUrl,
        category,
        members,
        postsThisWeek,
      })),
    study: rankStudyMaterial(studyRows, viewer?.branch, 4).map((s) => ({ ...s, createdAt: s.createdAt.toISOString() })),
    colleges: collegeRows.map((c) => ({ ...c, postsThisWeek: Number(c.postsThisWeek) })),
    games: featuredGames(8).map((g) => ({ slug: g.slug, title: g.title, thumb: g.thumb, categoryName: g.categoryName })),
  };

  homeCache.set(key, home);
  return home;
}
