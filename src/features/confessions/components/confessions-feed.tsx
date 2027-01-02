"use client";

import { Loader2, Lock, SlidersHorizontal, VenetianMask } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ConfessionComposerInline } from "./confession-composer-inline";
import { ConfessionEmptyState } from "./confession-empty-state";
import { ConfessionSidebar } from "./confession-sidebar";
import { CampusUnlockMeter } from "@/features/growth/components/campus-unlock-meter";
import { SignupWallCard } from "@/features/growth/components/signup-wall-card";
import { useCampusStats } from "@/features/growth/hooks/use-campus-stats";
import { Button } from "@/ui/button";
import { Chip } from "@/ui/chip";
import { FeedCard } from "@/features/feed/components/feed-card";
import { FeedErrorState } from "@/features/feed/components/feed-state-cards";
import { CollegeScopeControl, collegeScopeLabel } from "@/features/colleges/components/college-scope-control";
import { ScrollRail } from "@/ui/scroll-rail";
import { SegmentedControl } from "@/ui/segmented-control";
import { ConfessionsFeedSkeleton } from "@/ui/skeleton-card";
import { useFeed } from "@/features/feed/hooks/use-feed";
import type { FeedPost } from "@/lib/feed/feed-post";
import { useProfile } from "@/features/session/hooks/use-profile";
import { PREVIEW_POST_COUNT } from "@/lib/growth/constants";
import { wordLabel } from "@/lib/content/local-words";
import { useLocalWords } from "@/features/posts/hooks/use-local-words";
import { cn } from "@/lib/utils";
import { HomeTabs } from "@/features/feed/components/home-tabs";

const CONFESSION_SORTS = [
  { id: "latest", label: "Latest" },
  { id: "trending", label: "Trending" },
  { id: "top_voted", label: "Top" },
] as const;

/** The tag is what posts are filtered by, so it is the same in every country. Only the label is local. */
const HOSTEL_TAG = "#HostelLore";

const TOPIC_CHIPS = [
  { label: "Hostel", tag: HOSTEL_TAG },
  { label: "Placements", tag: "#PlacementTea" },
  { label: "Crush", tag: "#CampusCrush" },
  { label: "Exams", tag: "#ExamVent" },
  { label: "Profs", tag: "#ProfTales" },
];

export function ConfessionsFeed() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { profile, isLoading: profileLoading, error: profileError } = useProfile();
  const signedOut = !profileLoading && !profile && Boolean(profileError);
  const { campus } = useCampusStats(!signedOut);
  const words = useLocalWords();

  // Default to all colleges so a new campus never opens on an empty page.
  const rawScope = searchParams.get("scope");
  const scope: "CAMPUS" | "GLOBAL" = rawScope === "CAMPUS" ? "CAMPUS" : "GLOBAL";

  const rawSort = searchParams.get("sort") || "latest";
  const [currentSort, setCurrentSort] = useState<string>(rawSort);
  const [randomSeed, setRandomSeed] = useState<number>(0);
  const [showFilters, setShowFilters] = useState(false);

  // Keep the selected sort in sync with browser back/forward navigation.
  useEffect(() => {
    setCurrentSort(rawSort);
  }, [rawSort]);

  // Active hashtag filter
  const activeTag = searchParams.get("tag") || "";
  const isFiltered = Boolean(activeTag) || currentSort !== "latest";
  const [optimisticPosts, setOptimisticPosts] = useState<FeedPost[]>([]);

  const { feed, isLoading, isLoadingMore, isReachingEnd, isError, setSize, mutate, refresh } = useFeed(
    scope,
    "CONFESSION",
    currentSort,
    "all",
    activeTag || undefined,
    randomSeed
  );

  // De-duplicate items safely and combine with optimistic posts
  const uniqueFeed = useMemo(() => {
    const map = new Map<string, FeedPost>();

    // Prepend optimistic posts that haven't landed in SWR feed yet
    for (const post of optimisticPosts) {
      if (post?.id) map.set(post.id, post);
    }

    if (feed) {
      for (const post of feed) {
        if (post?.id) {
          map.set(post.id, post);
        }
      }
    }

    return Array.from(map.values());
  }, [feed, optimisticPosts]);

  const [loadMoreNode, setLoadMoreNode] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!loadMoreNode || isReachingEnd || isLoadingMore || isError) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !isReachingEnd && !isLoadingMore) {
          setSize((s) => s + 1);
        }
      },
      { threshold: 0.05, rootMargin: "600px 0px" }
    );

    observer.observe(loadMoreNode);
    return () => observer.disconnect();
  }, [loadMoreNode, isReachingEnd, isLoadingMore, isError, setSize]);

  function handleScopeToggle(newScope: "CAMPUS" | "GLOBAL") {
    const params = new URLSearchParams(searchParams.toString());
    params.set("scope", newScope);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  function handleSortChange(sortId: string) {
    setCurrentSort(sortId);
    if (sortId === "random") {
      setRandomSeed((prev: number) => prev + 1);
    }
    const params = new URLSearchParams(searchParams.toString());
    params.set("sort", sortId);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  function handleTagSelect(tag: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (tag) {
      params.set("tag", tag);
    } else {
      params.delete("tag");
    }
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  function handleConfessionPosted(newPost: FeedPost) {
    setOptimisticPosts((prev) => [newPost, ...prev]);
    mutate();
  }

  const campusShortName = collegeScopeLabel(profile?.institution?.name);
  // A college under the student threshold shows the unlock meter instead of its own confessions.
  const campusLocked = scope === "CAMPUS" && campus !== null && !campus.unlocked;
  const visibleFeed = signedOut ? uniqueFeed.slice(0, PREVIEW_POST_COUNT) : uniqueFeed;

  return (
    <div className="-mx-[var(--gutter)] sm:mx-auto sm:w-full sm:max-w-7xl sm:px-4 sm:pb-3 lg:px-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 flex min-h-dvh min-w-0 flex-col overflow-clip sm:pb-12">
          <div className="sm:sticky sm:top-(--app-bar-h) z-30 bg-bg">
            <HomeTabs active="confessions" className="pb-0" />
            <div className="px-4 pt-3 pb-2">
              <h1 className="flex items-center gap-2 text-3xl">
                <VenetianMask className="size-7" aria-hidden />
                Confessions
              </h1>
              <p className="mt-0.5 flex items-center gap-1 text-xs text-fg-muted">
                <Lock className="size-3" aria-hidden />
                Your name is never shown here.
              </p>
            </div>

            <div className="flex items-center gap-2 px-4 pb-2">
              <div className="min-w-0 flex-1">
                <CollegeScopeControl
                  value={scope}
                  onChange={handleScopeToggle}
                  values={{ campus: "CAMPUS", all: "GLOBAL" }}
                  collegeName={profile?.institution?.name}
                  aria-label="Show confessions from"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowFilters((open) => !open)}
                aria-expanded={showFilters}
                aria-controls="confession-filters"
                aria-label="Sort and topics"
                className={cn(
                  "relative flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full transition-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hidden",
                  showFilters ? "bg-fg text-bg" : "text-fg-muted hover:bg-surface-muted hover:text-fg"
                )}
              >
                <SlidersHorizontal className="size-4" aria-hidden />
                {isFiltered && <span className="absolute right-2 top-2 size-2 rounded-full bg-brand" />}
              </button>
            </div>

            {/* Sort and topic are two separate controls that combine: "Trending" + "Hostel". Phones fold them away. */}
            <div id="confession-filters" className={cn(!showFilters && "hidden sm:block")}>
              <div className="flex items-center gap-2 px-4 pb-2">
                <span className="text-xs font-medium text-fg-muted">Sort</span>
                <SegmentedControl
                  size="sm"
                  value={currentSort}
                  onChange={handleSortChange}
                  aria-label="Sort confessions"
                  options={CONFESSION_SORTS.map((item) => ({ value: item.id, label: item.label }))}
                />
              </div>
              <ScrollRail aria-label="Filter by topic" className="gap-1.5 pb-2.5 select-none">
                <Chip size="sm" tone="soft" selected={!activeTag} onClick={() => handleTagSelect("")}>
                  All topics
                </Chip>
                {activeTag && !TOPIC_CHIPS.some((chip) => chip.tag === activeTag) && (
                  <Chip
                    size="sm"
                    tone="soft"
                    selected
                    onClick={() => handleTagSelect("")}
                    onRemove={() => handleTagSelect("")}
                  >
                    {activeTag}
                  </Chip>
                )}
                {TOPIC_CHIPS.map((chip) => {
                  const selected = chip.tag === activeTag;
                  return (
                    <Chip
                      key={chip.label}
                      size="sm"
                      tone="soft"
                      selected={selected}
                      onClick={() => handleTagSelect(selected ? "" : chip.tag)}
                    >
                      {chip.tag === HOSTEL_TAG ? wordLabel(words.hostel) : chip.label}
                    </Chip>
                  );
                })}
              </ScrollRail>
            </div>
          </div>

          {/* Phones: one compact trigger opens the full composer. */}
          <div className="px-2.5 pt-1 pb-2 sm:hidden">
            <Link
              href="/post/new?type=CONFESSION"
              className="board-sheet flex min-h-14 items-center gap-3 px-3 transition-ui hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-subtle text-brand-text">
                <VenetianMask className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1 truncate text-base text-fg-subtle">Write a confession…</span>
              <span className="shrink-0 text-xs font-medium text-fg-muted">No name</span>
            </Link>
          </div>

          <div className="hidden pt-1 sm:block">
            <ConfessionComposerInline
              scope={scope}
              campusName={campusShortName}
              onConfessionPosted={handleConfessionPosted}
            />
          </div>

          <div className="board-bleed board-stack pt-2 sm:pt-3">
            {campusLocked && campus ? (
              <CampusUnlockMeter campus={campus} />
            ) : isLoading && uniqueFeed.length === 0 ? (
              <ConfessionsFeedSkeleton />
            ) : uniqueFeed.length > 0 ? (
              <>
                {visibleFeed.map((post) => (
                  <FeedCard key={post.id} post={post} confession />
                ))}

                {signedOut ? (
                  <SignupWallCard placement="confessions" returnTo="/confessions" />
                ) : (
                  <div
                    ref={setLoadMoreNode}
                    className="flex flex-col items-center justify-center gap-2 py-8 text-sm text-fg-muted select-none"
                  >
                    {isError ? (
                      <Button variant="ghost" size="sm" onClick={() => void mutate()}>
                        Couldn&apos;t load more. Try again
                      </Button>
                    ) : isLoadingMore ? (
                      <span className="flex items-center gap-2" role="status">
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                        Loading more…
                      </span>
                    ) : !isReachingEnd ? (
                      <Button variant="secondary" size="sm" onClick={() => setSize((n) => n + 1)}>
                        Load more
                      </Button>
                    ) : (
                      <span>You&apos;re all caught up</span>
                    )}
                  </div>
                )}
              </>
            ) : isError ? (
              <FeedErrorState onRetry={() => void refresh()} />
            ) : (
              <ConfessionEmptyState
                scope={scope}
                campusName={campusShortName}
                activeTag={activeTag}
                onOpenComposer={() => router.push("/post/new?type=CONFESSION")}
                onResetFilter={() => {
                  handleTagSelect("");
                }}
              />
            )}
          </div>
        </div>

        <div className="hidden lg:block lg:col-span-4 sticky top-[calc(var(--app-bar-h)+1rem)]">
          <ConfessionSidebar
            scope={scope}
            onScopeChange={handleScopeToggle}
            campusName={campusShortName}
            activeTag={activeTag}
            onTagSelect={handleTagSelect}
          />
        </div>
      </div>
    </div>
  );
}
