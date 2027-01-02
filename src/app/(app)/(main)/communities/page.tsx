import { PUBLIC_PROFILE_COLUMNS } from "@/server/social/profile-columns";
import { and, count, desc, eq, exists, ilike, isNotNull, ne, or } from "drizzle-orm";
import type { Metadata } from "next";
import {
  CommunitiesIndexClient,
  type CommunityItem,
} from "@/features/communities/components/communities-index-client";
import { currentCommunityCategory, LEGACY_ARTS_CATEGORY } from "@/config/community-categories";
import { membershipColumns } from "@/server/communities/membership";
import { getDb } from "@/server/db";
import { communities, communityMembers, posts } from "@/server/db/schema";
import type { FeedPost } from "@/lib/feed/feed-post";
import { absoluteUrl, breadcrumbJsonLd, buildMetadata } from "@/lib/seo";
import { JsonLd } from "@/lib/seo/json-ld-script";
import { getCachedAuthUser, getCachedUserProfile } from "@/server/platform/server-cache";
import { sanitizeAnonRow } from "@/server/posts/anonymity";
import { communityPostVisibleSql } from "@/server/posts/post-visibility";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const params = await searchParams;
  // Search results, personal tabs and paging are not separate pages for search engines.
  const filtered = Boolean(params.q || params.page || (params.tab && params.tab !== "explore"));
  return buildMetadata({
    title: "Communities",
    description:
      "Find clubs, branch groups and interest communities from colleges in India and beyond. Read their posts, join the group chat, or start your own for free.",
    path: "/communities",
    image: { url: "/og-communities.png", width: 1200, height: 630, alt: "Communities on CampusLoop" },
    noindex: filtered,
  });
}

const COMMUNITY_PAGE_SIZE = 12;
const FEED_PAGE_SIZE = 10;
const VALID_TABS = new Set(["explore", "feed", "my_communities"]);

function stringParam(value: string | string[] | undefined, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function pageParam(value: string) {
  const page = Number.parseInt(value, 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}

export default async function CommunitiesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const rawTab = stringParam(params.tab, "explore");
  const tab = VALID_TABS.has(rawTab) ? rawTab : "explore";
  const q = stringParam(params.q).trim();
  const category = stringParam(params.category, "All");
  const requestedPage = pageParam(stringParam(params.page, "1"));

  const user = await getCachedAuthUser();
  const db = getDb();
  const profile = user ? await getCachedUserProfile(user.id) : null;

  const communityFilters = [];

  const sort = stringParam(params.sort, "trending");
  const orderClause =
    sort === "newest"
      ? [desc(communities.createdAt)]
      : sort === "name"
        ? [communities.name]
        : [desc(communities.points), desc(communities.createdAt)];

  if (tab === "my_communities") {
    communityFilters.push(
      profile
        ? exists(
            db
              .select({ id: communityMembers.id })
              .from(communityMembers)
              .where(
                and(
                  eq(communityMembers.communityId, communities.id),
                  eq(communityMembers.userId, profile.id),
                  eq(communityMembers.status, "ACTIVE")
                )
              )
          )
        : eq(communities.id, "__no_guest_membership__")
    );
  } else {
    const activeMembership = profile
      ? exists(
          db
            .select({ id: communityMembers.id })
            .from(communityMembers)
            .where(
              and(
                eq(communityMembers.communityId, communities.id),
                eq(communityMembers.userId, profile.id),
                eq(communityMembers.status, "ACTIVE")
              )
            )
        )
      : undefined;

    communityFilters.push(
      activeMembership
        ? or(ne(communities.privacy, "UNLISTED"), activeMembership)
        : ne(communities.privacy, "UNLISTED")
    );

    if (tab === "explore" && category !== "All") {
      if (category === "Music & Arts") {
        communityFilters.push(
          or(eq(communities.category, "Music & Arts"), eq(communities.category, LEGACY_ARTS_CATEGORY))
        );
      } else {
        communityFilters.push(eq(communities.category, category));
      }
    }

    if (tab !== "my_communities" && q) {
      const pattern = `%${q}%`;
      communityFilters.push(or(ilike(communities.name, pattern), ilike(communities.description, pattern)));
    }
  }

  const communityWhere = and(...communityFilters);
  const [{ value: communityTotal }] = await db
    .select({ value: count(communities.id) })
    .from(communities)
    .where(communityWhere);

  let myCommunityCount = 0;
  if (profile) {
    const [{ value: myTotal }] = await db
      .select({ value: count(communities.id) })
      .from(communities)
      .where(
        exists(
          db
            .select({ id: communityMembers.id })
            .from(communityMembers)
            .where(
              and(
                eq(communityMembers.communityId, communities.id),
                eq(communityMembers.userId, profile.id),
                eq(communityMembers.status, "ACTIVE")
              )
            )
        )
      );
    myCommunityCount = Number(myTotal || 0);
  }

  const totalCommunities = Number(communityTotal || 0);
  const totalCommunityPages = Math.max(1, Math.ceil(totalCommunities / COMMUNITY_PAGE_SIZE));
  const communityPage = Math.min(requestedPage, totalCommunityPages);

  const [communityRows, postCounts, categoryCountsRaw] = await Promise.all([
    db.query.communities.findMany({
      where: communityWhere,
      orderBy: orderClause,
      limit: COMMUNITY_PAGE_SIZE,
      offset: (communityPage - 1) * COMMUNITY_PAGE_SIZE,
      // The rows go to the browser of every visitor, private clubs included.
      columns: { inviteCode: false },
      extras: membershipColumns(profile?.id ?? null),
      with: {
        creator: { columns: { id: true, username: true, displayName: true, avatarUrl: true } },
      },
    }),
    db
      .select({
        communityId: posts.communityId,
        count: count(posts.id),
      })
      .from(posts)
      .where(and(isNotNull(posts.communityId), eq(posts.status, "PUBLISHED"), eq(posts.isSeeded, false)))
      .groupBy(posts.communityId),
    db
      .select({
        category: communities.category,
        count: count(communities.id),
      })
      .from(communities)
      .where(ne(communities.privacy, "UNLISTED"))
      .groupBy(communities.category),
  ]);

  const postCountsMap: Record<string, number> = {};
  for (const p of postCounts) {
    if (p.communityId) postCountsMap[p.communityId] = Number(p.count || 0);
  }

  const categoryCounts: Record<string, number> = { All: 0 };
  for (const c of categoryCountsRaw) {
    categoryCounts.All += Number(c.count || 0);
    if (c.category) {
      const key = currentCommunityCategory(c.category);
      categoryCounts[key] = (categoryCounts[key] || 0) + Number(c.count || 0);
    }
  }

  let initialPosts: FeedPost[] = [];
  let feedTotalPages = 1;
  let feedTotal = 0;

  if (tab === "feed") {
    const feedFilters = [
      isNotNull(posts.communityId),
      eq(posts.status, "PUBLISHED"),
      eq(posts.isSeeded, false),
      communityPostVisibleSql(profile?.id),
    ];
    if (q) {
      const pattern = `%${q}%`;
      feedFilters.push(or(ilike(posts.title, pattern), ilike(posts.body, pattern)) as never);
    }

    const feedWhere = and(...feedFilters);
    const [{ value: postTotal }] = await db
      .select({ value: count(posts.id) })
      .from(posts)
      .where(feedWhere);
    feedTotal = Number(postTotal || 0);
    feedTotalPages = Math.max(1, Math.ceil(feedTotal / FEED_PAGE_SIZE));
    const feedPage = Math.min(requestedPage, feedTotalPages);

    const rawPosts = await db.query.posts.findMany({
      where: feedWhere,
      orderBy: [desc(posts.createdAt)],
      limit: FEED_PAGE_SIZE,
      offset: (feedPage - 1) * FEED_PAGE_SIZE,
      with: {
        author: { columns: PUBLIC_PROFILE_COLUMNS },
        institution: true,
        community: true,
        votes: true,
        comments: true,
        pollOptions: { with: { votes: true } },
      },
    });

    initialPosts = rawPosts.map((post) => {
      const votesCount = (post.votes || []).reduce((sum, vote) => sum + vote.value, 0);
      const commentsCount = (post.comments || []).length;
      const userVote = profile
        ? (post.votes || []).find((vote) => vote.userId === profile.id)?.value || 0
        : 0;
      const pollOptions = post.pollOptions?.map((option) => {
        const votesCount = (option.votes || []).length;
        return {
          id: option.id,
          text: option.text,
          votesCount,
          userVoted: profile ? (option.votes || []).some((vote) => vote.userId === profile.id) : false,
        };
      });
      const hasVotedPoll = pollOptions?.some((option) => option.userVoted) || false;
      const totalPollVotes = pollOptions?.reduce((sum, option) => sum + option.votesCount, 0) || 0;

      return {
        ...sanitizeAnonRow(post),
        votesCount,
        commentsCount,
        userVote,
        pollOptions,
        hasVotedPoll,
        totalPollVotes,
        votes: undefined,
        comments: undefined,
      } as unknown as FeedPost;
    });
  }

  const listing = {
    "@type": "CollectionPage",
    "@id": `${absoluteUrl("/communities")}#page`,
    url: absoluteUrl("/communities"),
    name: "Communities",
    description: "Clubs, branch groups and interest communities from colleges in India and beyond.",
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: communityRows.length,
      itemListElement: communityRows
        .filter((comm) => comm.privacy === "PUBLIC")
        .slice(0, 12)
        .map((comm, idx) => ({
          "@type": "ListItem",
          position: idx + 1,
          name: `c/${comm.name}`,
          url: absoluteUrl(`/communities/${comm.slug || comm.id}`),
        })),
    },
  };

  return (
    <>
      {tab === "explore" && !q && (
        <JsonLd data={[listing, breadcrumbJsonLd([{ name: "Communities", path: "/communities" }])]} />
      )}
      <CommunitiesIndexClient
        initialCommunities={communityRows as unknown as CommunityItem[]}
        initialPosts={initialPosts}
        profileId={profile?.id || ""}
        page={tab === "feed" ? Math.min(requestedPage, feedTotalPages) : communityPage}
        totalPages={tab === "feed" ? feedTotalPages : totalCommunityPages}
        totalCount={tab === "feed" ? feedTotal : totalCommunities}
        myCommunityCount={myCommunityCount}
        categoryCounts={categoryCounts}
        postCountsMap={postCountsMap}
        currentSort={sort}
      />
    </>
  );
}
