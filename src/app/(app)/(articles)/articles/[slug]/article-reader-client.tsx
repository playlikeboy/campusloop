"use client";

import { ArrowLeft, Edit3 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { ArticleCard } from "@/features/articles/components/article-card";
import { ArticleCommentsSection } from "@/features/articles/components/article-comments-section";
import { ArticleListenButton } from "@/features/articles/components/article-listen-button";
import {
  type ArticleSource,
  ArticleRelatedBox,
  ArticleSources,
  type InBodyLink,
} from "@/features/articles/components/article-seo-parts";
import {
  ArticleAuthorCard,
  ArticleByline,
  ArticleEngagementBar,
} from "@/features/articles/components/article-reader-parts";
import { ArticleToc } from "@/features/articles/components/article-toc";
import { ReadingProgress } from "@/features/articles/components/reading-progress";
import { useArticleEngagement } from "@/features/articles/hooks/use-article-engagement";
import { MarkdownContent } from "@/features/articles/components/markdown-content";
import { BOARD_COLUMN, BOARD_INSET } from "@/features/shell/components/board-page";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { getCategoryMeta } from "@/config/articles";
import { type Byline, EDITORIAL_BIO } from "@/lib/articles/byline";
import { splitAfterSecondSection, stripLeadingTitle } from "@/lib/articles/seo";
import { cn } from "@/lib/utils";

export type { InBodyLink };

interface ArticleReaderClientProps {
  article: {
    id: string;
    slug: string;
    title: string;
    subtitle?: string | null;
    content: string;
    excerpt?: string | null;
    coverImageUrl?: string | null;
    category?: string | null;
    tags?: string[] | null;
    readingTimeMinutes?: number | null;
    viewsCount?: number | null;
    upvotesCount?: number | null;
    downvotesCount?: number | null;
    publishedAt?: Date | string | null;
    createdAt: Date | string;
    authorId: string;
    status?: string | null;
    author?: {
      id: string;
      username: string;
      displayName: string;
      avatarUrl?: string | null;
      bio?: string | null;
      branch?: string | null;
      course?: string | null;
      points?: number | null;
      institution?: {
        name: string;
        slug: string;
      } | null;
    } | null;
    institution?: {
      name: string;
      slug: string;
    } | null;
  };
  currentProfile?: {
    id: string;
    username: string;
    displayName?: string | null;
    avatarUrl?: string | null;
    role?: string | null;
  } | null;
  initialUserVote?: number;
  initialIsSaved?: boolean;
  initialIsFollowingAuthor?: boolean;
  relatedArticles?: any[];
  /** Who the article is credited to (real author or CampusLoop Editorial). */
  byline?: Byline;
  /** Three links shown in the "Related on CampusLoop" box inside the body. */
  inBodyLinks?: InBodyLink[];
  sources?: ArticleSource[];
  categoryHref?: string;
}

export function ArticleReaderClient({
  article,
  currentProfile,
  initialUserVote = 0,
  initialIsSaved = false,
  initialIsFollowingAuthor = false,
  relatedArticles = [],
  byline,
  inBodyLinks = [],
  sources = [],
  categoryHref,
}: ArticleReaderClientProps) {
  const hasSentViewRef = useRef(false);
  const handle = (article.author?.username || "").replace(/^@/, "");
  const engagement = useArticleEngagement({
    slug: article.slug,
    title: article.title,
    excerpt: article.excerpt,
    authorId: article.authorId,
    authorUsername: article.author?.username,
    viewerId: currentProfile?.id,
    initialUpvotes: article.upvotesCount || 0,
    initialUserVote,
    initialIsSaved,
    initialIsFollowing: initialIsFollowingAuthor,
  });

  const isOwner = currentProfile?.id === article.authorId || currentProfile?.role === "ADMIN";
  const catMeta = getCategoryMeta(article.category);
  const isViewerHub =
    article.institution?.slug === "viewer-hub" ||
    article.author?.institution?.slug === "viewer-hub" ||
    Boolean(article.institution?.name?.toLowerCase().includes("viewer hub")) ||
    Boolean(article.author?.institution?.name?.toLowerCase().includes("viewer hub"));
  const college = isViewerHub
    ? null
    : article.institution?.name?.split(",")[0] || article.author?.institution?.name?.split(",")[0] || null;
  const isEditorial = byline?.kind === "organization";
  const author = isEditorial
    ? { name: byline.name, handle: "", avatarUrl: "/logo.png", bio: EDITORIAL_BIO, college: null, href: byline.path }
    : {
        name: article.author?.displayName || "Student writer",
        handle,
        avatarUrl: article.author?.avatarUrl,
        bio: article.author?.bio,
        college,
        href: byline?.path ?? (handle ? `/@${handle}` : undefined),
      };
  // The h1 already shows the title; many bodies open with the same line as a heading.
  const body = stripLeadingTitle(article.content, article.title);
  const bodyParts = inBodyLinks.length > 0 ? splitAfterSecondSection(body) : null;

  const date = new Date(article.publishedAt || article.createdAt);
  const dateLabel = date.toLocaleDateString("en-IN", { month: "long", day: "numeric", year: "numeric" });

  // Count a view after 3 seconds on the page, once per mount.
  useEffect(() => {
    if (hasSentViewRef.current) return;
    const timer = setTimeout(() => {
      hasSentViewRef.current = true;
      fetch(`/api/articles/${article.slug}/view`, { method: "POST" }).catch(() => {});
    }, 3000);
    return () => clearTimeout(timer);
  }, [article.slug]);

  return (
    <div className={cn(BOARD_COLUMN, "board-stack min-h-dvh max-w-3xl pt-2 pb-32")}>
      <ReadingProgress />

      <div className="flex items-center justify-between gap-3 pr-4 pl-1.5 sm:px-0">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/articles">
            <ArrowLeft className="size-4" />
            Articles
          </Link>
        </Button>
        {isOwner && (
          <Button variant="outline" size="sm" asChild>
            <Link href={`/articles/${article.slug}/edit`}>
              <Edit3 className="size-4" />
              Edit
            </Link>
          </Button>
        )}
      </div>

      <article className="space-y-6 board-sheet px-4 py-5 sm:space-y-8 sm:p-8">
        <header className="space-y-4">
          <div className="flex items-center gap-2">
            {categoryHref ? (
              <Link href={categoryHref} className="rounded-full">
                <Badge variant="neutral">{catMeta.label}</Badge>
              </Link>
            ) : (
              <Badge variant="neutral">{catMeta.label}</Badge>
            )}
            {article.status && article.status !== "PUBLISHED" && (
              <Badge variant="warning">{article.status === "DRAFT" ? "Draft" : "Archived"}</Badge>
            )}
          </div>
          <h1 className="text-[2rem] leading-[1.1] text-fg text-balance sm:text-5xl sm:leading-[1.05]">{article.title}</h1>
          {article.subtitle && (
            <p className="text-lg text-fg-muted text-pretty sm:text-xl">{article.subtitle}</p>
          )}
          <ArticleByline
            author={author}
            readingMinutes={article.readingTimeMinutes || 3}
            dateLabel={dateLabel}
            dateIso={date.toISOString()}
            canFollow={!isEditorial && Boolean(handle) && currentProfile?.id !== article.authorId}
            engagement={engagement}
          />
        </header>

        {article.coverImageUrl && (
          <figure className="overflow-hidden rounded-lg bg-surface-muted">
            <img src={article.coverImageUrl} alt="" className="max-h-[480px] w-full object-cover" />
          </figure>
        )}

        <div className="flex flex-col gap-3">
          <div>
            <ArticleListenButton title={article.title} content={article.content} />
          </div>
          <ArticleToc content={body} />
        </div>

        <div className="max-w-[68ch] text-fg">
          {bodyParts ? (
            <>
              <MarkdownContent content={bodyParts[0]} autoEmbed className="text-lg leading-[1.7]" />
              <ArticleRelatedBox links={inBodyLinks} />
              <MarkdownContent content={bodyParts[1]} autoEmbed className="text-lg leading-[1.7]" />
            </>
          ) : (
            <MarkdownContent content={body} autoEmbed className="text-lg leading-[1.7]" />
          )}
        </div>

        {article.tags && article.tags.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="Tags">
            {article.tags.map((tag) => {
              const clean = tag.replace(/^#/, "");
              return (
                <li key={tag}>
                  <Link
                    href={`/articles?tag=${encodeURIComponent(clean)}`}
                    className="inline-flex h-9 items-center rounded-full bg-surface-muted px-3.5 text-sm font-medium text-fg-muted transition-ui hover:bg-surface-sunken hover:text-fg"
                  >
                    #{clean}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        <ArticleSources sources={sources} />
        <ArticleEngagementBar engagement={engagement} />
      </article>

      <ArticleAuthorCard author={author} />
      <ArticleCommentsSection articleSlug={article.slug} currentProfile={currentProfile} />

      {relatedArticles.length > 0 && (
        <section aria-labelledby="related-reads" className="space-y-2 pt-4">
          <h2 id="related-reads" className={cn(BOARD_INSET, "text-2xl text-fg")}>
            Read next
          </h2>
          <div className="divide-y divide-border board-sheet">
            {relatedArticles.map((rel) => (
              <ArticleCard key={rel.id} article={rel} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
