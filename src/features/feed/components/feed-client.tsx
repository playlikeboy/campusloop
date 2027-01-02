"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CampusBroadcastBanner } from "./campus-broadcast-banner";
import { CollegePromptCard } from "./college-prompt-card";
import { ContinueCourseCard, useContinueCourse } from "./continue-course-card";
import { FeedAcademicsSpotlight } from "./feed-academics-spotlight";
import { FeedEventSpotlight } from "./feed-event-spotlight";
import { FeedHeader } from "./feed-header";
import { FeedMarketplaceSpotlight } from "./feed-marketplace-spotlight";
import { FeedQuickComposer } from "./feed-quick-composer";
import { FeedRecommendedUsers } from "./feed-recommended-users";
import { FeedCaughtUpCard, FeedEmptyState, FeedErrorState } from "./feed-state-cards";
import { LocationOptInCard } from "@/features/geo/components/location-opt-in-card";
import { CommunityFeedCard } from "@/features/growth/components/community-feed-card";
import { SignupWallCard } from "@/features/growth/components/signup-wall-card";
import { InviteMomentWatcher } from "@/features/invite/components/invite-nudge";
import { GetStartedCard } from "@/features/onboarding/components/get-started-card";
import { Button } from "@/ui/button";
import { FeedCard } from "./feed-card";
import { InlineCommunitiesWidget } from "./inline-feed-widgets";
import { RightSidebar } from "@/features/shell/components/right-sidebar";
import { ScrollToTop } from "@/ui/scroll-to-top";
import { FeedLoadingMoreSkeleton, FeedSkeleton } from "@/ui/skeleton-card";
import { StoryRing } from "@/features/stories/components/story-ring";
import { useMyLearning } from "@/features/courses/hooks/use-courses";
import { useFeed, useStories } from "@/features/feed/hooks/use-feed";
import type { FeedPost } from "@/lib/feed/feed-post";
import { useFeedImpressions } from "@/features/feed/hooks/use-feed-impressions";
import { useProfile } from "@/features/session/hooks/use-profile";
import { PREVIEW_POST_COUNT } from "@/lib/growth/constants";
import { isCollegeVerifiedUser } from "@/lib/account/user-verification";
import { getCollegeShortName } from "@/lib/utils";
import { HomeTabs } from "./home-tabs";

function readSavedVisibility(): string | null {
  try {
    return typeof window !== "undefined" ? localStorage.getItem("campusloop_feed_visibility") : null;
  } catch {
    return null;
  }
}

export function FeedClient({ forcedType }: { forcedType?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  // Dashboard state synced with URL
  const initialScope = (searchParams.get("scope") as "CAMPUS" | "GLOBAL") || "GLOBAL";
  const [scope, setScopeState] = useState<"CAMPUS" | "GLOBAL">(initialScope);
  const initialType = forcedType || searchParams.get("type") || "ALL";
  const [type, setTypeState] = useState<string>(initialType);
  const sortParam = searchParams.get("sort") || "for_you";
  const [sort, setSortState] = useState<string>(sortParam);
  const [visibility, setVisibility] = useState<string>("all");
  const { profile, isLoading: profileLoading, error: profileError, mutate: mutateProfile } = useProfile();
  // Set when a member picks their college from the prompt card: the campus feed reloads once the scope flips.
  const [reloadCampus, setReloadCampus] = useState(false);
  // Signed-out visitors get a short preview of real posts, then the sign-up card.
  const signedOut = !profileLoading && !profile && Boolean(profileError);
  const trackImpression = useFeedImpressions(Boolean(profile?.id), sort);

  // Follow the address (back, forward, a link). It runs only when the address changes:
  // a tap sets the state first, and the old address must not put it back.
  useEffect(() => {
    setScopeState((searchParams.get("scope") as "CAMPUS" | "GLOBAL") || "GLOBAL");
    setSortState(searchParams.get("sort") || "for_you");
    setTypeState(forcedType || searchParams.get("type") || "ALL");
  }, [searchParams, forcedType]);

  function handleScopeChange(newScope: "CAMPUS" | "GLOBAL") {
    setScopeState(newScope);
    const params = new URLSearchParams(searchParams.toString());
    params.set("scope", newScope);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  function handleTypeChange(newType: string) {
    setTypeState(newType);
    // Keep the college and sort the reader picked; only the category changes.
    const params = new URLSearchParams(searchParams.toString());
    params.delete("type");
    if (params.get("sort") === "memes") params.delete("sort");
    const query = params.toString();
    router.push(`${newType === "ALL" ? "/feeds" : `/posts/${newType}`}${query && `?${query}`}`);
  }

  function handleResetFilters() {
    setTypeState("ALL");
    setSortState("for_you");
    handleVisibilityChange("all");
    router.push(scope === "CAMPUS" ? "/feeds?scope=CAMPUS" : "/feeds");
  }

  function handleSortChange(newSort: string) {
    setSortState(newSort);
    const params = new URLSearchParams(searchParams.toString());
    params.set("sort", newSort);
    if (forcedType) {
      // The category page keeps its own type.
    } else if (newSort === "memes") {
      params.set("type", "MEME");
      setTypeState("MEME");
    } else if (type === "MEME") {
      params.delete("type");
      setTypeState("ALL");
    }
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  useEffect(() => {
    const savedMode = readSavedVisibility();
    const mode = profile?.feedVisibility ?? savedMode ?? "ALL";
    setVisibility(mode === "NON_ANONYMOUS" ? "public" : "all");

    function handleSync(e: CustomEvent<string>) {
      const activeMode = e.detail || readSavedVisibility() || "ALL";
      setVisibility(activeMode === "NON_ANONYMOUS" ? "public" : "all");
    }

    if (typeof window !== "undefined") {
      window.addEventListener("campusloop_feed_visibility_change" as any, handleSync as any);
    }
    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("campusloop_feed_visibility_change" as any, handleSync as any);
      }
    };
  }, [profile?.feedVisibility]);

  function handleVisibilityChange(newVis: string) {
    setVisibility(newVis);
    const newMode = newVis === "public" ? "NON_ANONYMOUS" : "ALL";
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("campusloop_feed_visibility", newMode);
      } catch {
        // Private mode or blocked storage: the choice still applies for this visit.
      }
      window.dispatchEvent(new CustomEvent("campusloop_feed_visibility_change", { detail: newMode }));
    }
  }

  const {
    feed,
    isLoading: feedLoading,
    isLoadingMore,
    isValidating,
    isReachingEnd,
    isError,
    setSize,
    mutate,
    refresh,
  } = useFeed(scope, type, sort, visibility);

  useEffect(() => {
    if (!reloadCampus || scope !== "CAMPUS") return;
    setReloadCampus(false);
    void refresh();
  }, [reloadCampus, scope, refresh]);

  async function handleCollegeJoined() {
    await mutateProfile();
    setReloadCampus(true);
    handleScopeChange("CAMPUS");
  }

  const displayedPosts: FeedPost[] = useMemo(() => {
    if (!feed) return [];
    const seen = new Set<string>();
    const uniquePosts: FeedPost[] = [];

    for (const post of feed) {
      if (!post?.id || seen.has(post.id)) continue;
      // Named only hides anonymous posts and confessions. Verified only also
      // hides posts from unverified members (the server filters too).
      if (visibility === "public" || visibility === "verified") {
        if (post.isAnonymous || post.type === "CONFESSION") {
          continue;
        }
      }
      if (visibility === "verified" && !isCollegeVerifiedUser(post.author)) {
        continue;
      }
      seen.add(post.id);
      uniquePosts.push(post);
    }

    return uniquePosts;
  }, [feed, visibility]);

  const visiblePosts = signedOut ? displayedPosts.slice(0, PREVIEW_POST_COUNT) : displayedPosts;

  const learning = useMyLearning(!forcedType && Boolean(profile?.id));
  const continueCourse = useContinueCourse(learning.data?.learning ?? []);

  const { stories, mutate: mutateStories, isLoading: storiesLoading } = useStories();

  // Infinite scroll trigger ref and observer with 600px prefetch rootMargin
  const [loadMoreRef, setLoadMoreRef] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!loadMoreRef || isReachingEnd || isLoadingMore || isError) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setSize((s) => s + 1);
        }
      },
      { threshold: 0.05, rootMargin: "600px" }
    );

    observer.observe(loadMoreRef);
    return () => observer.disconnect();
  }, [loadMoreRef, isReachingEnd, isLoadingMore, isError, setSize]);

  const storyUsers = (stories || [])
    .filter((s) => s?.user)
    .map((s) => ({
      id: s.user.id,
      displayName: s.user.displayName,
      username: s.user.username,
      avatarUrl: s.user.avatarUrl,
      stories: s.stories,
    }));

  return (
    <>
      <div className="-mx-[var(--gutter)] flex items-start justify-center gap-8 sm:mx-auto sm:w-full sm:max-w-[1020px]">
        <div className="board-bleed board-stack min-h-dvh w-full max-w-[640px] min-w-0 text-fg sm:pb-8">
          <h1 className="sr-only">Feed</h1>
          {!forcedType && <HomeTabs active="feed" className="pb-0" />}

          <FeedHeader
            scope={scope}
            onScopeChange={handleScopeChange}
            sort={sort}
            onSortChange={handleSortChange}
            type={type}
            onTypeChange={handleTypeChange}
            visibility={visibility}
            onVisibilityChange={handleVisibilityChange}
            onReset={handleResetFilters}
            institutionSlug={
              (profile?.institution?.name && getCollegeShortName({ name: profile.institution.name })) ||
              profile?.institution?.slug ||
              "Campus"
            }
            onRefresh={refresh}
            isRefreshing={isValidating}
          />

          {/* One card at most asks for something before the first post: the course they are in, else first steps. */}
          {!forcedType && continueCourse.next && (
            <ContinueCourseCard next={continueCourse.next} onHide={continueCourse.hide} />
          )}
          {!forcedType && profile && !continueCourse.next && !learning.isLoading && (
            <>
              <CollegePromptCard profile={profile} onJoined={handleCollegeJoined} />
              <GetStartedCard enabled={Boolean(profile.id)} className="min-w-0 overflow-hidden" />
            </>
          )}
          {!forcedType && <InviteMomentWatcher enabled={Boolean(profile?.id)} />}

          {/* Stories only take space when someone has actually posted one. */}
          {!storiesLoading && storyUsers.length > 0 && (
            <section className="w-full min-w-0" aria-label="Stories">
              <StoryRing users={storyUsers} mutateStories={mutateStories} />
            </section>
          )}

          <FeedQuickComposer profile={profile} scope={scope} />

          <CampusBroadcastBanner scope={scope} institutionId={profile?.institutionId} />

          <div className="board-stack">
            {feedLoading && (!feed || feed.length === 0) ? (
              <FeedSkeleton />
            ) : isError && (!feed || feed.length === 0) ? (
              <FeedErrorState onRetry={() => refresh()} />
            ) : displayedPosts.length > 0 ? (
              <>
                {visiblePosts.map((post, idx) => (
                  <div key={post.id} className="board-stack">
                    <div ref={trackImpression} data-feed-post-id={post.id}>
                      <FeedCard post={post} currentUserId={profile?.id} />
                    </div>
                    {/* A few calm discovery slots between posts, spaced out so the feed stays about people. */}
                    {idx === 1 && <LocationOptInCard enabled={Boolean(profile?.id)} />}
                    {idx === 3 && <FeedEventSpotlight />}
                    {idx === 4 && !signedOut && <CommunityFeedCard />}
                    {idx === 6 && <FeedRecommendedUsers className="lg:hidden" />}
                    {idx === 10 && <FeedAcademicsSpotlight />}
                    {idx === 15 && <FeedMarketplaceSpotlight />}
                    {idx === 21 && <InlineCommunitiesWidget />}
                  </div>
                ))}

                {signedOut && <SignupWallCard placement="feeds" returnTo="/feeds" />}

                {!signedOut && !isReachingEnd && (
                  <div ref={setLoadMoreRef} className="w-full">
                    {isError ? (
                      <div className="flex justify-center py-6">
                        <Button variant="ghost" size="sm" onClick={() => mutate()}>
                          Couldn&apos;t load more. Try again
                        </Button>
                      </div>
                    ) : (
                      <FeedLoadingMoreSkeleton />
                    )}
                  </div>
                )}

                {!signedOut && isReachingEnd && <FeedCaughtUpCard />}
              </>
            ) : (
              <FeedEmptyState />
            )}
          </div>
        </div>

        <aside aria-label="Trends and people" className="hidden w-[340px] shrink-0 self-stretch lg:block">
          <RightSidebar />
        </aside>
      </div>

      <ScrollToTop />
    </>
  );
}
