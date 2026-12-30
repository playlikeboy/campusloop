import { ArrowLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CommentPermalinkView } from "@/features/posts/components/comment-permalink-view";
import { ParentPostContextCard } from "@/features/posts/components/parent-post-context-card";
import { getDb } from "@/server/db";
import { stripHiddenAuthor } from "@/lib/content/confession-privacy";
import { viewerCanReadPost } from "@/server/posts/post-visibility";
import { buildMetadata, serializeJsonLd } from "@/lib/seo";
import { fitDescription, fitTitle } from "@/lib/seo/describe";
import { richTextToPlain } from "@/lib/content/rich-text-blocks";
import { isCommentIndexable } from "@/server/seo/public-comments";
import { getCachedAuthUser, getCachedCommentDetail, getCachedUserProfile } from "@/server/platform/server-cache";
import { cleanSnippet } from "@/lib/utils";

interface CommentPageProps {
  params: Promise<{ id: string; commentId: string }>;
}

export async function generateMetadata({ params }: CommentPageProps): Promise<Metadata> {
  const { id, commentId } = await params;
  const comment = await getCachedCommentDetail(commentId);
  const path = `/post/${id}/comment/${commentId}`;

  if (!comment || comment.postId !== id || comment.status !== "PUBLISHED") {
    return buildMetadata({ title: "Comment", description: "A comment on CampusLoop.", path, noindex: true });
  }

  const post = comment.post;
  // Private-community posts: generic metadata, so a link preview cannot quote members-only text.
  if (!post || post.status !== "PUBLISHED" || !(await viewerCanReadPost(getDb(), post, null))) {
    return buildMetadata({ title: "Comment", description: "A comment on CampusLoop.", path, noindex: true });
  }
  const commentAuthor = comment.isAnonymous
    ? "Anonymous"
    : comment.author?.displayName || comment.author?.username || "A student";
  const postTitle = post?.title?.trim() || cleanSnippet(post?.body || "", 50) || "a post";
  const campus = post.institution?.name?.split(",")[0] || "CampusLoop";

  return buildMetadata({
    title: fitTitle(`${commentAuthor} replies: ${cleanSnippet(comment.body, 60)}`),
    description: fitDescription(cleanSnippet(comment.body, 300) || "A comment from a student on CampusLoop.", [
      `Reply by ${commentAuthor} to "${postTitle}" at ${campus}`,
      "Read the full thread on CampusLoop",
    ]),
    path,
    type: "article",
    publishedTime: new Date(comment.createdAt).toISOString(),
    // Short, anonymous and community comments stay out of search; see isCommentIndexable.
    noindex: !isCommentIndexable(comment, post),
  });
}

export default async function CommentPermalinkPage({ params }: CommentPageProps) {
  const { id, commentId } = await params;
  const rawComment = await getCachedCommentDetail(commentId);

  if (!rawComment || rawComment.postId !== id || rawComment.status !== "PUBLISHED") {
    notFound();
  }

  // Anonymous posts and every confession lose their author before anything below reads it.
  const post = rawComment.post ? stripHiddenAuthor(rawComment.post) : null;
  if (!post || post.status !== "PUBLISHED") {
    notFound();
  }

  // Same gate as the post page: a private-community post, and its comments, are members-only.
  const user = await getCachedAuthUser();
  const profile = user ? await getCachedUserProfile(user.id) : null;
  const isStaffViewer = profile?.role === "MODERATOR" || profile?.role === "ADMIN";
  if (!isStaffViewer && !(await viewerCanReadPost(getDb(), post, profile?.id))) {
    notFound();
  }

  const commentAuthor = rawComment.isAnonymous
    ? rawComment.pseudonym || "Anonymous Student"
    : rawComment.author?.displayName || rawComment.author?.username || "Student";

  const postTitle = post.title?.trim() || cleanSnippet(post.body, 60) || "Campus Discussion";
  const postAuthor = post.isAnonymous
    ? "Anonymous Student"
    : post.author?.displayName || post.author?.username || "Student";

  const collegeName = post.institution?.name?.split(",")[0] || "Campus";

  // Sanitize author details for anonymous parent comment
  const sanitizedComment = {
    ...rawComment,
    author: rawComment.isAnonymous ? null : rawComment.author,
  };

  // Sanitize author details for anonymous replies
  const sanitizedReplies = (rawComment.replies || []).map((reply) => ({
    ...reply,
    author: reply.isAnonymous ? null : reply.author,
  }));

  // Only public comments on public posts get structured data
  const isIndexable = isCommentIndexable(rawComment, post);

  // Schema.org JSON-LD structured data for Comment & DiscussionForumPosting
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Comment",
    "@id": `https://campusloop.space/post/${id}/comment/${commentId}`,
    url: `https://campusloop.space/post/${id}/comment/${commentId}`,
    datePublished: rawComment.createdAt ? new Date(rawComment.createdAt).toISOString() : undefined,
    dateModified: rawComment.updatedAt ? new Date(rawComment.updatedAt).toISOString() : undefined,
    text: richTextToPlain(rawComment.body),
    author: {
      "@type": "Person",
      name: commentAuthor,
      ...(!rawComment.isAnonymous && rawComment.author?.username
        ? { url: `https://campusloop.space/@${rawComment.author.username}` }
        : {}),
    },
    parentItem: {
      "@type": "DiscussionForumPosting",
      "@id": `https://campusloop.space/post/${id}`,
      url: `https://campusloop.space/post/${id}`,
      headline: postTitle,
      text: richTextToPlain(post.body),
      datePublished: post.createdAt ? new Date(post.createdAt).toISOString() : undefined,
      author: {
        "@type": "Person",
        name: postAuthor,
        ...(!post.isAnonymous && post.author?.username
          ? { url: `https://campusloop.space/@${post.author.username}` }
          : {}),
      },
      publisher: {
        "@type": "Organization",
        name: "CampusLoop",
        url: "https://campusloop.space",
        logo: {
          "@type": "ImageObject",
          url: "https://campusloop.space/logo.png",
        },
      },
    },
  };

  return (
    <div className="w-full h-full overflow-y-auto bg-bg">
      {isIndexable ? (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />
      ) : null}

      <div className="max-w-2xl mx-auto px-4 py-5 sm:py-8 space-y-6">
        {/* The comment is shown as a card below, so the page heading is for screen readers and search engines. */}
        <h1 className="sr-only">
          {commentAuthor} replies to {postAuthor}: {cleanSnippet(rawComment.body, 110)}
        </h1>
        {/* Navigation & Breadcrumbs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2">
          <Link
            href={`/post/${id}`}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-fg-muted hover:text-fg transition-ui cursor-pointer"
          >
            <ArrowLeft className="size-4" aria-hidden />
            <span>Back to the post</span>
          </Link>

          {/* Breadcrumb Trail for SEO & Google Navigation */}
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-xs text-fg-subtle overflow-hidden"
          >
            <Link href="/feeds" className="hover:text-fg transition-ui truncate">
              Home
            </Link>
            <ChevronRight className="size-3 shrink-0 text-fg-subtle" />
            {post.institution && (
              <>
                <Link
                  href={
                    post.institution.slug
                      ? `/college/${post.institution.slug}`
                      : `/college/${post.institution.id}`
                  }
                  className="hover:text-fg transition-ui truncate max-w-[120px]"
                >
                  {collegeName}
                </Link>
                <ChevronRight className="size-3 shrink-0 text-fg-subtle" />
              </>
            )}
            <Link href={`/post/${id}`} className="hover:text-fg transition-ui truncate max-w-[100px]">
              Post
            </Link>
            <ChevronRight className="size-3 shrink-0 text-fg-subtle" />
            <span className="text-fg font-semibold truncate" aria-current="page">
              Comment
            </span>
          </nav>
        </div>

        {/* 1. Parent Post Context Card */}
        <ParentPostContextCard
          post={{
            id: post.id,
            title: post.title,
            body: post.body,
            type: post.type,
            scope: post.scope,
            isAnonymous: post.isAnonymous,
            isSeeded: post.isSeeded,
            pseudonym: post.pseudonym,
            createdAt: post.createdAt,
            commentsCount: post.comments?.length || 0,
            author: post.author,
            institution: post.institution,
          }}
        />

        {/* 2. Highlighted Comment & Direct Replies View */}
        <CommentPermalinkView
          comment={sanitizedComment}
          replies={sanitizedReplies}
          postAuthorId={post.authorId}
          postCollegeName={collegeName}
        />
      </div>
    </div>
  );
}
