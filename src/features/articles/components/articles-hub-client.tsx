"use client";

import { AlertCircle, BookOpen, Loader2, PenTool, RotateCw } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import useSWRInfinite from "swr/infinite";
import { ArticleCard } from "./article-card";
import { ArticleRowsSkeleton } from "./article-rows-skeleton";
import { ArticlesHubFilters } from "./articles-hub-filters";
import { ArticlesRightSidebar } from "./articles-right-sidebar";
import { BOARD_INSET, BoardPage } from "@/features/shell/components/board-page";
import { CollegeScopeControl } from "@/features/colleges/components/college-scope-control";
import { Button } from "@/ui/button";
import { EmptyState } from "@/ui/empty-state";
import type { ArticleCategoryGroupKey, ArticleFeedTab } from "@/config/articles";
import { fetcher } from "@/lib/browser/api";
import { haptics } from "@/lib/browser/haptics";
import { cn } from "@/lib/utils";

interface ArticlesPage {
  articles: any[];
  hasMore: boolean;
}

interface ArticlesHubClientProps {
  initialArticles?: any[];
  initialProfile?: any | null;
}

export function ArticlesHubClient({ initialArticles = [], initialProfile = null }: ArticlesHubClientProps) {
  const searchParams = useSearchParams();
  const pathname = usePathname();

  // The URL holds the filters, so links to a topic work from this page too.
  const activeTab = (searchParams.get("tab") as ArticleFeedTab) || "latest";
  const selectedCategory = searchParams.get("category") || "ALL";
  const activeTag = searchParams.get("tag") || "";

  const [selectedGroup, setSelectedGroup] = useState<ArticleCategoryGroupKey>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>(searchParams.get("q") || "");
  const [debouncedQuery, setDebouncedQuery] = useState<string>(searchQuery);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const observerTargetRef = useRef<HTMLDivElement | null>(null);

  const rawScope = searchParams.get("scope");
  const scope: "CAMPUS" | "GLOBAL" = rawScope === "CAMPUS" ? "CAMPUS" : "GLOBAL";

  // Debounce search input by 300ms
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 300);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  // Sync state to URL search params cleanly
  const updateUrlParams = useCallback(
    (updates: { tab?: string; category?: string; tag?: string; q?: string; scope?: string }) => {
      const p = new URLSearchParams(searchParams.toString());

      if (updates.tab !== undefined) {
        if (updates.tab && updates.tab !== "latest") p.set("tab", updates.tab);
        else p.delete("tab");
      }
      if (updates.category !== undefined) {
        if (updates.category && updates.category !== "ALL") p.set("category", updates.category);
        else p.delete("category");
      }
      if (updates.tag !== undefined) {
        if (updates.tag) p.set("tag", updates.tag);
        else p.delete("tag");
      }
      if (updates.q !== undefined) {
        if (updates.q) p.set("q", updates.q);
        else p.delete("q");
      }
      if (updates.scope !== undefined) {
        if (updates.scope === "CAMPUS") p.set("scope", "CAMPUS");
        else p.delete("scope");
      }

      const queryString = p.toString();
      window.history.replaceState(null, "", queryString ? `${pathname}?${queryString}` : pathname);
    },
    [searchParams, pathname]
  );

  function clearFilters() {
    setSearchQuery("");
    setDebouncedQuery("");
    setSelectedGroup("ALL");
    updateUrlParams({ category: "ALL", tag: "", q: "" });
  }

  const query = debouncedQuery.trim();
  const isFiltered = Boolean(query || activeTag || selectedCategory !== "ALL");

  const { data, error, isLoading, isValidating, size, setSize, mutate } = useSWRInfinite<ArticlesPage>(
    (index, previous) => {
      if (previous && !previous.hasMore) return null;
      const params = new URLSearchParams({
        page: String(index + 1),
        limit: "12",
        feed: activeTab,
        category: selectedCategory,
        scope,
        sort: activeTab === "trending" ? "trending" : activeTab === "for_you" ? "popular" : "latest",
      });
      if (activeTag) params.set("tag", activeTag);
      if (query) params.set("q", query);
      return `/api/articles?${params.toString()}`;
    },
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 10000 }
  );

  const loadedCount = data?.length ?? 0;
  const hasMore = Boolean(data?.[loadedCount - 1]?.hasMore);
  const isLoadingMore = loadedCount > 0 && size > loadedCount && isValidating;

  useEffect(() => {
    const target = observerTargetRef.current;
    if (!target) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !isValidating && !error) void setSize((n) => n + 1);
      },
      { rootMargin: "300px" }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [setSize, hasMore, isValidating, error]);

  async function handleRefresh() {
    setIsRefreshing(true);
    haptics.medium();
    await mutate().catch(() => undefined);
    setTimeout(() => setIsRefreshing(false), 500);
  }

  // The server sends the first page of the default view only.
  const isDefaultView = activeTab === "latest" && scope === "GLOBAL" && !isFiltered;
  const loadedArticles = data?.flatMap((page) => page.articles ?? []);
  const displayArticles = loadedArticles
    ? Array.from(new Map(loadedArticles.map((a) => [a.id, a])).values())
    : isDefaultView
      ? initialArticles
      : [];
  const featuredArticle = !isFiltered && displayArticles.length > 0 ? displayArticles[0] : null;
  const listArticles = featuredArticle ? displayArticles.slice(1) : displayArticles;

  const emptyCopy =
    activeTab === "saved"
      ? { title: "No saved articles yet", description: "Tap the bookmark on any article to keep it here." }
      : activeTab === "following"
        ? {
            title: "Nothing from people you follow",
            description: "Follow writers you like and their new articles show up here.",
          }
        : isFiltered
          ? { title: "No articles match", description: "Try another word or clear the filters." }
          : { title: "No articles yet", description: "Write the first one for your campus." };

  return (
    <BoardPage
      title="Articles"
      description="Placement stories, study guides and campus life, written by students."
      className="max-w-5xl pb-6"
      actions={
        <>
          <Button
            variant="outline"
            size="icon"
            onClick={handleRefresh}
            aria-label="Refresh articles"
            title="Refresh articles"
          >
            <RotateCw className={cn("size-4", isRefreshing && "animate-spin")} />
          </Button>
          <Button asChild>
            <Link href="/articles/new">
              <PenTool className="size-4" />
              Write
            </Link>
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 items-start gap-2 sm:gap-3 lg:grid-cols-12 lg:gap-6">
        <div className="board-stack min-w-0 lg:col-span-8">
          {initialProfile?.institutionId && (
            <div className={BOARD_INSET}>
              <CollegeScopeControl
                className="sm:max-w-64"
                value={scope}
                onChange={(next) => updateUrlParams({ scope: next })}
                values={{ campus: "CAMPUS", all: "GLOBAL" }}
              />
            </div>
          )}
          <ArticlesHubFilters
            signedIn={Boolean(initialProfile)}
            activeTab={activeTab}
            onTabChange={(tab) => updateUrlParams({ tab })}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            activeTag={activeTag}
            onClearTag={() => updateUrlParams({ tag: "" })}
            selectedGroup={selectedGroup}
            onGroupChange={(group) => {
              setSelectedGroup(group);
            }}
            selectedCategory={selectedCategory}
            onCategoryChange={(category) => updateUrlParams({ category })}
          />

          {error && displayArticles.length === 0 ? (
            <EmptyState
              icon={AlertCircle}
              title="Couldn't load articles"
              description="Check your connection and try again."
              action={<Button onClick={handleRefresh}>Try again</Button>}
              bordered
            />
          ) : isLoading && displayArticles.length === 0 ? (
            <ArticleRowsSkeleton />
          ) : displayArticles.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title={emptyCopy.title}
              description={emptyCopy.description}
              action={
                isFiltered ? (
                  <Button variant="secondary" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : (
                  <Button asChild>
                    <Link href="/articles/new">
                      <PenTool className="size-4" />
                      Write an article
                    </Link>
                  </Button>
                )
              }
              bordered
            />
          ) : (
            <>
              {featuredArticle && <ArticleCard article={featuredArticle} featured={true} />}

              {listArticles.length > 0 && (
                <div className="divide-y divide-border board-sheet">
                  {listArticles.map((art) => (
                    <ArticleCard key={art.id} article={art} />
                  ))}
                </div>
              )}

              <div ref={observerTargetRef} className="py-6 text-center">
                {isLoadingMore && (
                  <p className="flex items-center justify-center gap-2 text-sm text-fg-muted">
                    <Loader2 className="size-4 animate-spin text-brand-text" />
                    Loading more
                  </p>
                )}
                {error && (
                  <Button variant="secondary" onClick={handleRefresh}>
                    Couldn't load more. Try again
                  </Button>
                )}
                {data && !hasMore && displayArticles.length > 6 && (
                  <p className="text-sm text-fg-subtle">That's all for now.</p>
                )}
              </div>
            </>
          )}
        </div>

        <aside className="lg:col-span-4 lg:self-stretch" aria-label="More from articles">
          <ArticlesRightSidebar />
        </aside>
      </div>
    </BoardPage>
  );
}
