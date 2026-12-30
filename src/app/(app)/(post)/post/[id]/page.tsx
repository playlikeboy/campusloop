import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { LoopDeckItem } from "@/features/reels/lib/deck-types";
import { PostReelsDeck } from "@/features/reels/components/post-reels-deck";
import { getDb } from "@/server/db";
import { academicResources, posts } from "@/server/db/schema";
import type { FeedPost } from "@/features/feed/hooks/use-feed";
import { slugifyAcademicResource } from "@/server/academics/slug";
import { sanitizeAnonRow } from "@/server/posts/anonymity";
import { hidesAuthor } from "@/lib/content/confession-privacy";
import { formatApiFeedPosts, resolveFeedPage } from "@/server/feed/feed";
import { loadFollowedPostActivity } from "@/server/feed/feed-social-context";
import { getRecommendedUsers } from "@/server/recommendations/recommended-users";
import { campusOnlyVisibleSql, communityPostVisibleSql, isCampusOnlyPost, viewerCanReadPost } from "@/server/posts/post-visibility";
import { getRelatedPosts } from "@/server/recommendations/related-posts";
import { richTextToPlain } from "@/lib/content/rich-text-blocks";
import {
  absoluteUrl,
  breadcrumbJsonLd,
  buildMetadata,
  graphJsonLd,
  SITE_URL,
  serializeJsonLd,
} from "@/lib/seo";
import { fitDescription, fitTitle, TITLE_MAX } from "@/lib/seo/describe";
import { getCachedAuthUser, getCachedPostDetail, getCachedUserProfile } from "@/server/platform/server-cache";
import { cleanSnippet } from "@/lib/utils";

interface PostPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PostPageProps): Promise<Metadata> {
  const { id } = await params;
  const post = await getCachedPostDetail(id);

  // 404 here, not only in the page: metadata resolves before streaming starts,
  // so this is the last point a real 404 status can be sent.
  if (!post || post.status === "DELETED") notFound();

  // Members-only (private community) and not-yet-public posts get generic, noindexed
  // metadata: link unfurls must not quote a body the requester may not be allowed to read.
  if (post.status !== "PUBLISHED" || !(await viewerCanReadPost(getDb(), post, null))) {
    return buildMetadata({ title: "Post · CampusLoop", description: "A post on CampusLoop.", path: `/post/${id}`, noindex: true });
  }

  const isPrivate =
    post.isSeeded ||
    post.status !== "PUBLISHED" ||
    post.isAnonymous ||
    post.type === "ANONYMOUS" ||
    post.type === "CONFESSION";
  const authorName = hidesAuthor(post) ? "Anonymous" : post.author?.displayName || "A student";
  const campus = post.institution?.name?.split(",")[0] || "CampusLoop";
  const kind = post.type === "CONFESSION" ? "Confession" : post.type === "POLL" ? "Poll" : "Post";

  const snippet = cleanSnippet(post.body, 400);
  const headline = cleanSnippet(post.body, 200);
  // "Hello" or "Test" is not a search result anyone wants.
  const isThin = snippet.length < 40;
  // "<first line> · <campus>" when both fit in 60 characters with the site name, else the first line alone.
  const withCampus = `${fitTitle(headline, TITLE_MAX - campus.length - 3)} · ${campus}`;
  const title =
    headline.length < 20
      ? fitTitle(`${kind} by ${authorName} · ${campus}`)
      : campus.length <= 20
        ? withCampus
        : fitTitle(headline);

  return buildMetadata({
    title,
    description: fitDescription(snippet || `A ${kind.toLowerCase()} from a student at ${campus}`, [
      `${kind} by ${authorName} at ${campus} on CampusLoop`,
      "Read the replies and join the discussion",
    ]),
    path: `/post/${id}`,
    type: "article",
    publishedTime: new Date(post.createdAt).toISOString(),
    // Anonymous posts, confessions and posts for one college stay out of search engines regardless of status.
    noindex: isPrivate || isThin || isCampusOnlyPost(post),
  });
}

export default async function PostDetailPage({ params }: PostPageProps) {
  const { id } = await params;
  const user = await getCachedAuthUser();
  const db = getDb();

  // 1. Fetch initial post and current user profile
  const [rawPost, profile] = await Promise.all([
    getCachedPostDetail(id),
    user ? getCachedUserProfile(user.id) : Promise.resolve(null),
  ]);

  if (!rawPost || rawPost.status === "DELETED") {
    notFound();
  }

  // Same gate as GET /api/posts/[id]: held or hidden posts only for their author and staff,
  // private-community posts only for members.
  const isStaffViewer = profile?.role === "MODERATOR" || profile?.role === "ADMIN";
  if (rawPost.status !== "PUBLISHED" && !isStaffViewer && (!profile || rawPost.authorId !== profile.id)) {
    notFound();
  }
  if (!isStaffViewer && !(await viewerCanReadPost(db, rawPost, profile?.id))) {
    notFound();
  }

  // Format initial post to FeedPost format
  const votesCount = rawPost.votes.reduce((acc, vote) => acc + vote.value, 0);
  const commentsCount = rawPost.comments.length;
  const userVote = profile ? rawPost.votes.find((v) => v.userId === profile.id)?.value || 0 : 0;

  const formattedPollOptions = rawPost.pollOptions?.map((opt) => {
    const optVotesCount = opt.votes.length;
    const userVoted = profile ? opt.votes.some((v) => v.userId === profile.id) : false;
    return {
      id: opt.id,
      text: opt.text,
      votesCount: optVotesCount,
      userVoted,
    };
  });

  const hasVotedPoll = formattedPollOptions?.some((opt) => opt.userVoted) || false;
  const totalPollVotes = formattedPollOptions?.reduce((acc, opt) => acc + opt.votesCount, 0) || 0;

  const initialPost: FeedPost = {
    ...sanitizeAnonRow(rawPost),
    votesCount,
    commentsCount,
    userVote,
    pollOptions: formattedPollOptions,
    hasVotedPoll,
    totalPollVotes,
    votes: undefined,
  } as unknown as FeedPost;

  // 2. Concurrently fetch Followed Activity, Related Posts, Adjacent Campus Feed, User Suggestions, and Academic Vault Drops
  const [initialSocialMap, relatedItems, feedRows, suggestedPeers, academicDrops] = await Promise.all([
    profile?.id && !hidesAuthor(rawPost)
      ? loadFollowedPostActivity({ viewerProfileId: profile.id, postIds: [id] }).catch(() => new Map())
      : Promise.resolve(new Map()),
    getRelatedPosts(id, { limit: 6, currentUserId: profile?.id }).catch(() => []),
    resolveFeedPage({
      conditions: [
        eq(posts.status, "PUBLISHED"),
        eq(posts.isSeeded, false),
        communityPostVisibleSql(profile?.id),
        campusOnlyVisibleSql(profile?.id),
      ],
      sort: "for_you",
      limit: 12,
      offset: 0,
      userInstitutionId: rawPost.institutionId,
      viewerProfileId: profile?.id,
    }).catch(() => []),
    profile ? getRecommendedUsers(profile.id, { limit: 4 }).catch(() => []) : Promise.resolve([]),
    db.query.academicResources
      .findMany({
        where: rawPost.institutionId ? eq(academicResources.institutionId, rawPost.institutionId) : undefined,
        orderBy: [desc(academicResources.downloadsCount), desc(academicResources.createdAt)],
        limit: 2,
      })
      .catch(() => []),
  ]);

  initialPost.socialContext = !hidesAuthor(rawPost) ? initialSocialMap.get(id) || null : null;

  const formattedFeed = await formatApiFeedPosts(feedRows, profile?.id);

  // 3. Assemble Polymorphic Interstitial Deck
  const initialItems: LoopDeckItem[] = [{ type: "POST", post: initialPost }];
  const seenPostIds = new Set<string>([initialPost.id]);

  // Add first related post
  const relatedPosts = relatedItems.map((r) => r.post).filter((p) => !seenPostIds.has(p.id));
  if (relatedPosts[0]) {
    seenPostIds.add(relatedPosts[0].id);
    initialItems.push({ type: "POST", post: relatedPosts[0] });
  }

  // Add adjacent feed posts
  const adjacentPosts = formattedFeed.filter((p) => !seenPostIds.has(p.id));
  if (adjacentPosts[0]) {
    seenPostIds.add(adjacentPosts[0].id);
    initialItems.push({ type: "POST", post: adjacentPosts[0] as unknown as FeedPost });
  }

  // Interstitial 1: User suggestions (who to follow)
  if (suggestedPeers.length > 0) {
    initialItems.push({
      type: "USER_SUGGESTIONS",
      id: "deck-interstitial-users",
      users: suggestedPeers.map((u) => ({
        id: u.id,
        displayName: u.displayName,
        username: u.username,
        avatarUrl: u.avatarUrl,
        bio: u.bio,
        branch: u.branch,
        year: u.year,
        institutionName: u.institution?.name,
        isFollowing: u.isFollowing,
      })),
    });
  }

  // Add second related post
  if (relatedPosts[1]) {
    seenPostIds.add(relatedPosts[1].id);
    initialItems.push({ type: "POST", post: relatedPosts[1] });
  }

  // Add next adjacent feed post
  if (adjacentPosts[1]) {
    seenPostIds.add(adjacentPosts[1].id);
    initialItems.push({ type: "POST", post: adjacentPosts[1] as unknown as FeedPost });
  }

  // Interstitial 2: Academic Vault Drop
  if (academicDrops[0]) {
    const res = academicDrops[0];
    initialItems.push({
      type: "ACADEMIC_DROP",
      id: `deck-academic-${res.id}`,
      resource: {
        id: res.id,
        slug: slugifyAcademicResource({
          id: res.id,
          subjectCode: res.subjectCode,
          title: res.title || res.subjectName || "",
        }),
        title: res.title,
        subjectCode: res.subjectCode,
        subjectName: res.subjectName,
        branch: res.branch,
        semester: res.semester,
        resourceType: res.resourceType,
        fileUrl: res.fileUrl,
        driveUrl: res.driveUrl,
        downloadsCount: res.downloadsCount,
        institutionName: rawPost.institution?.name?.split(",")[0],
      },
    });
  }

  // Add remaining related and adjacent posts
  for (let i = 2; i < relatedPosts.length; i++) {
    if (!seenPostIds.has(relatedPosts[i].id)) {
      seenPostIds.add(relatedPosts[i].id);
      initialItems.push({ type: "POST", post: relatedPosts[i] });
    }
  }

  for (let i = 2; i < adjacentPosts.length; i++) {
    if (!seenPostIds.has(adjacentPosts[i].id)) {
      seenPostIds.add(adjacentPosts[i].id);
      initialItems.push({ type: "POST", post: adjacentPosts[i] as unknown as FeedPost });
    }
  }

  const campusName = rawPost.institution?.name?.split(",")[0] || "Campus";
  const postTitle = `${rawPost.type === "CONFESSION" ? "Confession" : "Discussion"} in ${campusName}`;
  // First line of the post, used as the page heading and the JSON-LD headline.
  const postHeadline = cleanSnippet(rawPost.body, 110) || postTitle;

  const postPath = `/post/${rawPost.id}`;
  const isIndexable =
    !rawPost.isSeeded &&
    rawPost.status === "PUBLISHED" &&
    !rawPost.isAnonymous &&
    rawPost.type !== "ANONYMOUS" &&
    rawPost.type !== "CONFESSION";

  const jsonLd = isIndexable
    ? graphJsonLd(
        {
          "@type": "DiscussionForumPosting",
          headline: postHeadline,
          text: richTextToPlain(rawPost.body),
          datePublished: rawPost.createdAt.toISOString(),
          dateModified: (rawPost.updatedAt ?? rawPost.createdAt).toISOString(),
          url: absoluteUrl(postPath),
          author: {
            "@type": "Person",
            name: rawPost.author?.displayName || "Student",
            url: rawPost.author?.username ? absoluteUrl(`/@${rawPost.author.username}`) : undefined,
          },
          publisher: { "@id": `${SITE_URL}/#organization` },
          // Top-level named comments, so crawlers and answer engines see the replies and their own pages.
          comment: rawPost.comments
            .filter((c) => !c.isAnonymous && !c.parentId)
            .sort((a, b) => (b.likesCount || 0) - (a.likesCount || 0))
            .slice(0, 20)
            .map((c) => ({
              "@type": "Comment",
              text: richTextToPlain(c.body),
              datePublished: c.createdAt.toISOString(),
              url: absoluteUrl(`${postPath}/comment/${c.id}`),
              author: { "@type": "Person", name: c.author?.displayName || "Student" },
            })),
          interactionStatistic: [
            {
              "@type": "InteractionCounter",
              interactionType: "https://schema.org/LikeAction",
              userInteractionCount: votesCount,
            },
            {
              "@type": "InteractionCounter",
              interactionType: "https://schema.org/CommentAction",
              userInteractionCount: commentsCount,
            },
          ],
        },
        breadcrumbJsonLd([
          rawPost.institution?.slug
            ? { name: campusName, path: `/college/${rawPost.institution.slug}` }
            : { name: "Colleges", path: "/colleges" },
          { name: postTitle, path: postPath },
        ])
      )
    : null;

  return (
    <>
      {jsonLd ? (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />
      ) : null}
      {/* The deck shows the post as a card, so the page heading is for screen readers and search engines. */}
      <h1 className="sr-only">
        {postHeadline}
        {hidesAuthor(rawPost) ? "" : ` by ${rawPost.author?.displayName || "a student"}`} · {campusName}
      </h1>
      <PostReelsDeck initialItems={initialItems} currentUserId={profile?.id} campusName={campusName} />
    </>
  );
}
