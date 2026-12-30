import { campusOnlyVisibleSql, communityPostVisibleSql } from "@/server/posts/post-visibility";
import { PUBLIC_PROFILE_COLUMNS } from "@/server/social/profile-columns";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import {
  academicPlaylists,
  academicResources,
  articles,
  comments,
  communities,
  events,
  posts,
  userProfiles,
  votes,
} from "@/server/db/schema";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { sanitizeAnonRow } from "@/server/posts/anonymity";
import { hidesAuthor, isConfession } from "@/lib/content/confession-privacy";
import { collegeSearch } from "@/server/colleges/search";
import { type EventViewer, listedEventsWhere } from "@/server/events/event-access";
import { formatApiFeedPosts } from "@/server/feed/feed";
import { getShowSeededPosts } from "@/server/platform/platform-config";
import { rememberSearch } from "@/server/search/search-history";
import { detectSearchIntent } from "@/lib/search/intent";
import type {
  SearchCategoryFilter,
  SearchResult,
  SearchScope,
} from "@/lib/search/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const db = getDb();
    const { searchParams } = new URL(request.url);
    const rawQ = (searchParams.get("q") || "").trim();
    const scope = (searchParams.get("scope") === "GLOBAL" || searchParams.get("scope") === "INDIA"
      ? "INDIA"
      : "CAMPUS") as SearchScope;
    const type = (searchParams.get("type") || "ALL").toUpperCase() as SearchCategoryFilter;
    const limitParam = Math.min(Math.max(Number(searchParams.get("limit")) || 20, 1), 60);

    if (!rawQ) {
      return NextResponse.json({
        query: "",
        scope,
        filter: type,
        total: 0,
        results: [],
        grouped: {},
        posts: [],
        colleges: [],
        users: [],
        communities: [],
        merchants: [],
        academics: [],
        playlists: [],
        events: [],
        articles: [],
      });
    }

    // Clean search token for symbol-prefixed searches (@username, #tag)
    const cleanQ = rawQ.replace(/^[@#]/, "").trim() || rawQ;
    const searchPattern = `%${cleanQ}%`;
    const prefixPattern = `${cleanQ}%`;
    const intent = detectSearchIntent(rawQ);

    // Resolve viewer's campus for campus scope filtering
    let viewer: EventViewer = null;
    try {
      const user = await hexclaveServerApp.getUser();
      if (user) {
        const profile = await db.query.userProfiles.findFirst({
          where: eq(userProfiles.userId, user.id),
          columns: { id: true, institutionId: true, role: true },
        });
        // Remembered searches personalise feed slots such as course picks.
        if (profile) {
          viewer = profile;
          await rememberSearch(profile.id, rawQ);
        }
      }
    } catch {
      // Viewer is guest/unauthenticated
    }
    const viewerProfileId = viewer?.id ?? null;
    const userInstitutionId = viewer?.institutionId ?? null;

    // Determine entity limits based on whether query asks for ALL or a specific entity
    const isAll = type === "ALL";
    const entityLimit = isAll ? 5 : limitParam;
    const showSeeded = await getShowSeededPosts();

    // Parallel fetch across entities
    const shouldFetchPeople = isAll || type === "PEOPLE";
    const shouldFetchPosts = isAll || type === "POSTS";
    const shouldFetchCommunities = isAll || type === "COMMUNITIES";
    const shouldFetchColleges = isAll || type === "COLLEGES" || type === "PLACES";
    const shouldFetchEvents = isAll || type === "EVENTS";
    const shouldFetchArticles = isAll || type === "ARTICLES";
    const shouldFetchAcademics = isAll || type === "ACADEMICS";

    const [
      foundUsers,
      foundPosts,
      foundCommunities,
      foundColleges,
      foundEvents,
      foundArticles,
      foundAcademics,
      foundPlaylists,
    ] = await Promise.all([
      // 1. People / Students
      shouldFetchPeople
        ? db.query.userProfiles.findMany({
            where: and(
              eq(userProfiles.isAi, false),
              showSeeded ? undefined : eq(userProfiles.isSeeded, false),
              or(
                ilike(userProfiles.username, searchPattern),
                ilike(userProfiles.displayName, searchPattern),
                ilike(userProfiles.officialName, searchPattern),
                ilike(userProfiles.headline, searchPattern)
              )
            ),
            limit: entityLimit,
            columns: PUBLIC_PROFILE_COLUMNS,
            with: { institution: true },
          })
        : Promise.resolve([]),

      // 2. Posts (published only, optional campus scope)
      shouldFetchPosts
        ? db.query.posts.findMany({
            where: and(
              eq(posts.status, "PUBLISHED"),
              communityPostVisibleSql(viewerProfileId),
              campusOnlyVisibleSql(viewerProfileId),
              showSeeded ? undefined : eq(posts.isSeeded, false),
              scope === "CAMPUS" && userInstitutionId ? eq(posts.institutionId, userInstitutionId) : undefined,
              or(ilike(posts.body, searchPattern), ilike(posts.title, searchPattern))
            ),
            limit: entityLimit,
            orderBy: [desc(posts.createdAt)],
            with: {
              author: { columns: PUBLIC_PROFILE_COLUMNS },
              institution: true,
              community: true,
              // Only the newest comment (the card's preview); totals come from
              // one aggregate query below instead of loading every vote and comment.
              comments: {
                where: eq(comments.status, "PUBLISHED"),
                orderBy: [desc(comments.createdAt)],
                limit: 1,
                with: { author: { columns: PUBLIC_PROFILE_COLUMNS } },
              },
              pollOptions: {
                with: { votes: true },
              },
            },
          })
        : Promise.resolve([]),

      // 3. Communities
      shouldFetchCommunities
        ? db.query.communities.findMany({
            where: and(
              or(ilike(communities.name, searchPattern), ilike(communities.description, searchPattern)),
              // PRIVATE and UNLISTED communities only show up for their creator and ACTIVE members.
              viewerProfileId
                ? or(
                    eq(communities.privacy, "PUBLIC"),
                    eq(communities.creatorId, viewerProfileId),
                    // Inner table written by name: in a relational query Drizzle re-qualifies
                    // interpolated columns with the root alias ("communities"."community_id").
                    sql`exists (select 1 from community_members cm where cm.community_id = ${communities.id} and cm.user_id = ${viewerProfileId} and cm.status = 'ACTIVE')`
                  )
                : eq(communities.privacy, "PUBLIC")
            ),
            limit: entityLimit,
          })
        : Promise.resolve([]),

      // 4. Colleges / Institutions
      shouldFetchColleges
        ? db.query.institutions.findMany({
            // Match quality, then popularity: "Oxford" finds University of Oxford first.
            where: collegeSearch(cleanQ).where,
            orderBy: collegeSearch(cleanQ).orderBy,
            limit: entityLimit,
          })
        : Promise.resolve([]),

      // 5. Events
      shouldFetchEvents
        ? db.query.events.findMany({
            where: and(
              listedEventsWhere(viewer),
              or(
                ilike(events.title, searchPattern),
                ilike(events.clubName, searchPattern),
                ilike(events.tagline, searchPattern),
                ilike(events.description, searchPattern)
              )
            ),
            limit: entityLimit,
            orderBy: [desc(events.startDate)],
          })
        : Promise.resolve([]),

      // 6. Articles
      shouldFetchArticles
        ? db.query.articles.findMany({
            where: and(
              eq(articles.status, "PUBLISHED"),
              or(
                ilike(articles.title, searchPattern),
                ilike(articles.subtitle, searchPattern),
                ilike(articles.excerpt, searchPattern)
              )
            ),
            limit: entityLimit,
            orderBy: [desc(articles.publishedAt)],
            with: { author: { columns: PUBLIC_PROFILE_COLUMNS } },
          })
        : Promise.resolve([]),

      // 7. Academic Resources
      shouldFetchAcademics
        ? db.query.academicResources.findMany({
            where: or(
              ilike(academicResources.title, searchPattern),
              ilike(academicResources.subjectName, searchPattern),
              ilike(academicResources.subjectCode, searchPattern),
              ilike(academicResources.description, searchPattern)
            ),
            limit: entityLimit,
            orderBy: [desc(academicResources.createdAt)],
            with: { institution: true, uploader: { columns: PUBLIC_PROFILE_COLUMNS } },
          })
        : Promise.resolve([]),

      // 8. Academic Playlists
      shouldFetchAcademics
        ? db.query.academicPlaylists.findMany({
            where: or(
              ilike(academicPlaylists.title, searchPattern),
              ilike(academicPlaylists.description, searchPattern)
            ),
            limit: entityLimit,
            orderBy: [desc(academicPlaylists.createdAt)],
            with: { creator: { columns: PUBLIC_PROFILE_COLUMNS } },
          })
        : Promise.resolve([]),
    ]);

    // Vote score and comment total per post, aggregated in SQL.
    const postCountRows = foundPosts.length
      ? await db
          .select({
            id: posts.id,
            commentCount: sql<number>`coalesce((select count(*)::int from ${comments} where ${comments.postId} = ${posts.id} and ${comments.status} = 'PUBLISHED'), 0)`,
            voteScore: sql<number>`coalesce((select sum(${votes.value})::int from ${votes} where ${votes.postId} = ${posts.id}), 0)`,
          })
          .from(posts)
          .where(inArray(posts.id, foundPosts.map((p) => p.id)))
      : [];
    const postCounts = new Map(postCountRows.map((r) => [r.id, r]));
    // Strip hidden authors here as well as in the formatter: anonymous posts
    // and every confession must never ship an author, whatever the caller does next.
    const postsWithCounts = foundPosts.map((p) => ({
      ...sanitizeAnonRow(p),
      _counts: {
        commentCount: Number(postCounts.get(p.id)?.commentCount) || 0,
        voteScore: Number(postCounts.get(p.id)?.voteScore) || 0,
      },
    }));

    const formattedPosts = await formatApiFeedPosts(postsWithCounts as any);

    // Build Normalized Search Results
    const normalizedPeople: SearchResult[] = foundUsers.map((u) => {
      const isExact = u.username.toLowerCase() === cleanQ.toLowerCase();
      const isPrefix = u.username.toLowerCase().startsWith(cleanQ.toLowerCase());
      return {
        id: u.id,
        type: "person",
        title: u.displayName || u.username,
        subtitle: `@${u.username}${u.institution?.name ? ` · ${u.institution.name.split(",")[0]}` : ""}`,
        description: u.headline || u.bio || undefined,
        imageUrl: u.avatarUrl,
        href: `/${u.username}`,
        metadata: {
          course: u.course || "",
          branch: u.branch || "",
          points: String(u.points || 0),
        },
        score: isExact ? 100 : isPrefix ? 80 : 50,
      };
    });

    const normalizedPosts: SearchResult[] = (formattedPosts as any[]).map((p) => {
      const author = p.author;
      const subtitle = hidesAuthor(p)
        ? isConfession(p)
          ? "Anonymous confession"
          : "Anonymous"
        : author?.displayName || (author?.username ? `@${author.username}` : "Student");
      const media = p.mediaUrls?.[0] || p.media?.[0]?.url || p.externalPost?.media?.[0]?.url || null;
      return {
        id: p.id,
        type: "post",
        title: p.title || p.body.slice(0, 90),
        subtitle,
        description: p.body,
        imageUrl: media,
        href: `/post/${p.id}`,
        metadata: {
          type: p.type,
          votes: String(p.votesCount || 0),
          comments: String(p.commentsCount || 0),
        },
        score: 40,
      };
    });

    const normalizedCommunities: SearchResult[] = foundCommunities.map((c) => ({
      id: c.id,
      type: "community",
      title: c.name,
      subtitle: c.category || "Campus Community",
      description: c.description || undefined,
      imageUrl: c.avatarUrl,
      href: `/communities/${c.id}`,
      metadata: {
        privacy: c.privacy,
      },
      score: c.name.toLowerCase() === cleanQ.toLowerCase() ? 95 : 60,
    }));

    const normalizedColleges: SearchResult[] = foundColleges.map((col) => ({
      id: col.id,
      type: "college",
      title: col.name,
      subtitle: [col.district, col.state].filter(Boolean).join(", ") || "Indian College Hub",
      description: col.description || undefined,
      imageUrl: col.logoUrl,
      href: col.slug ? `/colleges/${col.slug}` : `/colleges/${col.id}`,
      metadata: {
        nirfRank: col.nirfRank ? `#${col.nirfRank}` : "",
      },
      score: col.name.toLowerCase().includes(cleanQ.toLowerCase()) ? 70 : 40,
    }));

    const normalizedEvents: SearchResult[] = foundEvents.map((ev) => ({
      id: ev.id,
      type: "event",
      title: ev.title,
      subtitle: `${ev.clubName} · ${ev.mode}`,
      description: ev.tagline || ev.description.slice(0, 120),
      imageUrl: ev.bannerUrl,
      href: `/events/${ev.slug || ev.id}`,
      metadata: {
        venue: ev.venue || "Campus Venue",
        startDate: ev.startDate.toISOString(),
      },
      score: 65,
    }));

    const normalizedArticles: SearchResult[] = foundArticles.map((art) => ({
      id: art.id,
      type: "article",
      title: art.title,
      subtitle: `By ${art.author?.displayName || "Student"} · ${art.readingTimeMinutes} min read`,
      description: art.excerpt || art.subtitle || undefined,
      imageUrl: art.coverImageUrl,
      href: `/articles/${art.slug}`,
      metadata: {
        category: art.category,
      },
      score: 60,
    }));

    const normalizedAcademics: SearchResult[] = foundAcademics.map((res) => ({
      id: res.id,
      type: "academic",
      title: res.title,
      subtitle: `${res.subjectCode}: ${res.subjectName} · ${res.resourceType}`,
      description: res.description || undefined,
      href: `/academics/study-material/${res.id}`,
      metadata: {
        branch: res.branch,
        semester: String(res.semester),
        downloads: String(res.downloadsCount),
      },
      score: 65,
    }));

    // Grouping
    const grouped: Record<string, SearchResult[]> = {
      people: normalizedPeople,
      posts: normalizedPosts,
      communities: normalizedCommunities,
      colleges: normalizedColleges,
      events: normalizedEvents,
      articles: normalizedArticles,
      academics: normalizedAcademics,
    };

    // Flatten all results sorted by relevance score
    const allResults = [
      ...normalizedPeople,
      ...normalizedPosts,
      ...normalizedCommunities,
      ...normalizedColleges,
      ...normalizedEvents,
      ...normalizedArticles,
      ...normalizedAcademics,
    ].sort((a, b) => (b.score || 0) - (a.score || 0));

    return NextResponse.json({
      query: rawQ,
      scope,
      filter: type,
      intent,
      total: allResults.length,
      results: isAll ? allResults : (grouped[type.toLowerCase()] || allResults),
      grouped,
      // Backward compatibility keys
      posts: formattedPosts,
      colleges: foundColleges,
      users: foundUsers,
      communities: foundCommunities,
      merchants: [],
      academics: foundAcademics,
      playlists: foundPlaylists,
      events: foundEvents,
      articles: foundArticles,
    });
  } catch (error) {
    console.error("Global search error:", error);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
