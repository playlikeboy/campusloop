"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { FastCommentsModal } from "@/components/feed/fast-comments-modal";
import { DeckAcademicDropCard } from "@/components/post/deck/deck-academic-drop-card";
import type { LoopDeckItem } from "@/components/post/deck/deck-types";
import { DeckUserSuggestionsCard } from "@/components/post/deck/deck-user-suggestions-card";
import { PostReelCard } from "@/components/post/post-reel-card";
import type { FeedPost } from "@/hooks/use-feed";
import { fetcher } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { sounds } from "@/lib/sounds";
import { cn } from "@/lib/utils";

interface PostReelsDeckProps {
  initialItems: LoopDeckItem[];
  currentUserId?: string;
  campusName?: string;
}

export function PostReelsDeck({ initialItems, currentUserId, campusName }: PostReelsDeckProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [items, setItems] = useState<LoopDeckItem[]>(initialItems);
  const [activeIndex, setActiveIndex] = useState(0);
  const activeIndexRef = useRef(0);
  const hasUserInteractedRef = useRef(false);
  const [selectedPostForComments, setSelectedPostForComments] = useState<FeedPost | null>(null);
  const [page, setPage] = useState(1);
  const [activeTab, setActiveTab] = useState("for_you");
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const isProgrammaticScrollRef = useRef(false);
  const isWheelingRef = useRef(false);
  const touchStartYRef = useRef<number | null>(null);

  // Keep state firmly anchored at the requested post when initialItems changes
  const initialPostId = initialItems[0]?.type === "POST" ? initialItems[0].post.id : "";
  useEffect(() => {
    setItems(initialItems);
    setActiveIndex(0);
    activeIndexRef.current = 0;
    hasUserInteractedRef.current = false;
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
  }, [initialPostId]);

  // Ensure scroll is at 0 on initial mount
  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
  }, []);

  // Smooth scroll to target index
  const scrollToIndex = useCallback(
    (index: number) => {
      if (!containerRef.current || index < 0 || index >= items.length) return;
      hasUserInteractedRef.current = true;
      sounds.tap();
      haptics.light();
      isProgrammaticScrollRef.current = true;
      const targetElement = containerRef.current.children[index] as HTMLElement;
      if (targetElement) {
        targetElement.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
      activeIndexRef.current = index;
      setActiveIndex(index);

      const currentItem = items[index];
      if (currentItem && currentItem.type === "POST") {
        const currentPost = currentItem.post;
        const targetUrl = `/post/${currentPost.id}`;
        if (typeof window !== "undefined" && window.location.pathname !== targetUrl) {
          window.history.replaceState(null, "", targetUrl);
        }
        const author = currentPost.isAnonymous
          ? "Anonymous Student"
          : currentPost.author?.displayName || "Student";
        document.title = `${author}'s Loop | CampusLoop`;
      }

      setTimeout(() => {
        isProgrammaticScrollRef.current = false;
      }, 450);
    },
    [items]
  );

  // True when the gesture started inside a long post's own text area that can still
  // scroll that way. The reader is scrolling the text, so the deck must not change post.
  const innerCanScroll = useCallback((target: EventTarget | null, goingDown: boolean) => {
    let el = target as HTMLElement | null;
    while (el && el !== containerRef.current) {
      if (el.scrollHeight > el.clientHeight + 1) {
        const overflowY = getComputedStyle(el).overflowY;
        if (overflowY === "auto" || overflowY === "scroll") {
          const atEnd = goingDown ? el.scrollTop + el.clientHeight >= el.scrollHeight - 1 : el.scrollTop <= 0;
          if (!atEnd) return true;
        }
      }
      el = el.parentElement;
    }
    return false;
  }, []);

  // Desktop Mouse Wheel / Trackpad Snap Gesture Handler
  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      // Don't intercept if user is inside comments drawer
      if (selectedPostForComments) return;
      if (isWheelingRef.current || isProgrammaticScrollRef.current) return;
      hasUserInteractedRef.current = true;
      if (innerCanScroll(e.target, e.deltaY > 0)) return;

      const threshold = 28;
      if (e.deltaY > threshold) {
        if (activeIndexRef.current < items.length - 1) {
          isWheelingRef.current = true;
          scrollToIndex(activeIndexRef.current + 1);
          setTimeout(() => {
            isWheelingRef.current = false;
          }, 450);
        }
      } else if (e.deltaY < -threshold) {
        if (activeIndexRef.current > 0) {
          isWheelingRef.current = true;
          scrollToIndex(activeIndexRef.current - 1);
          setTimeout(() => {
            isWheelingRef.current = false;
          }, 450);
        }
      }
    },
    [innerCanScroll, items.length, scrollToIndex, selectedPostForComments]
  );

  // Mobile Touch Swipe Gesture Handlers
  function handleTouchStart(e: React.TouchEvent) {
    if (selectedPostForComments) return;
    hasUserInteractedRef.current = true;
    touchStartYRef.current = e.touches[0].clientY;
  }

  function handleTouchMove() {
    hasUserInteractedRef.current = true;
  }

  function handleTouchEnd(e: React.TouchEvent) {
    if (selectedPostForComments || touchStartYRef.current === null) return;
    hasUserInteractedRef.current = true;
    const touchEndY = e.changedTouches[0].clientY;
    const deltaY = touchStartYRef.current - touchEndY;
    touchStartYRef.current = null;

    // Touch scrolling between posts is native scroll snap; moving again from script made the
    // deck skip a post or jump away while someone scrolled a long post. Script only handles
    // the end of the deck, where there is nothing left to snap to.
    const swipeThreshold = 40;
    if (
      deltaY > swipeThreshold &&
      activeIndexRef.current >= items.length - 1 &&
      !innerCanScroll(e.target, true)
    ) {
      loadMorePosts(true);
    }
  }

  // Helper to construct query URL based on active tab
  const getFeedUrl = useCallback((tab: string, pageNum: number) => {
    let sortParam = "for_you";
    let typeParam = "";
    let hashtagParam = "";

    if (tab === "latest") {
      sortParam = "latest";
    } else if (tab === "clubs") {
      sortParam = "trending";
      typeParam = "COMMUNITY";
    } else if (tab === "opportunities") {
      sortParam = "latest";
      hashtagParam = "opportunities";
    }

    const params = new URLSearchParams();
    params.set("page", String(pageNum));
    params.set("limit", "15");
    params.set("sort", sortParam);
    params.set("scope", "GLOBAL");
    if (typeParam) params.set("type", typeParam);
    if (hashtagParam) params.set("hashtag", hashtagParam);

    return `/api/feed?${params.toString()}`;
  }, []);

  // Load more posts when near bottom of deck - Truly infinite scroll with feed algorithm
  const loadMorePosts = useCallback(
    async (autoAdvance = false) => {
      if (isLoadingMore) return;
      setIsLoadingMore(true);
      try {
        const nextPage = page + 1;
        const url = getFeedUrl(activeTab, nextPage);
        const data = await fetcher<FeedPost[] | { posts: FeedPost[] }>(url);
        const rawPosts: FeedPost[] = Array.isArray(data) ? data : data?.posts || [];

        if (rawPosts.length > 0) {
          setItems((prev) => {
            const existingPostIds = new Set(
              prev.filter((i) => i.type === "POST").map((i) => (i as { post: FeedPost }).post.id)
            );
            const freshPosts = rawPosts.filter((p) => !existingPostIds.has(p.id));
            if (freshPosts.length === 0) return prev;
            const newItems: LoopDeckItem[] = freshPosts.map((p) => ({ type: "POST", post: p }));
            return [...prev, ...newItems];
          });
          setPage(nextPage);

          if (autoAdvance) {
            setTimeout(() => {
              scrollToIndex(activeIndexRef.current + 1);
            }, 150);
          }
        } else {
          // Fallback: If page runs dry, cycle in trending/viral campus posts so scroll never ends
          const fallbackData = await fetcher<FeedPost[] | { posts: FeedPost[] }>(
            `/api/feed?page=1&limit=20&sort=trending&scope=GLOBAL`
          );
          const fallbackPosts: FeedPost[] = Array.isArray(fallbackData)
            ? fallbackData
            : fallbackData?.posts || [];
          if (fallbackPosts.length > 0) {
            setItems((prev) => {
              const existingPostIds = new Set(
                prev.filter((i) => i.type === "POST").map((i) => (i as { post: FeedPost }).post.id)
              );
              const freshPosts = fallbackPosts.filter((p) => !existingPostIds.has(p.id));
              if (freshPosts.length === 0) return prev;
              return [...prev, ...freshPosts.map((p) => ({ type: "POST", post: p }) as LoopDeckItem)];
            });
            if (autoAdvance) {
              setTimeout(() => {
                scrollToIndex(activeIndexRef.current + 1);
              }, 150);
            }
          }
        }
      } catch {
        // Ignore network error
      } finally {
        setIsLoadingMore(false);
      }
    },
    [isLoadingMore, page, activeTab, getFeedUrl, scrollToIndex]
  );

  // Pre-fetch next posts on mount so user always has immediate swipe continuity
  useEffect(() => {
    if (items.length <= 2) {
      loadMorePosts();
    }
  }, []);

  // Tab change handler with instant refresh & smooth reset to top
  const handleTabChange = useCallback(
    async (tabId: string) => {
      setActiveTab(tabId);
      hasUserInteractedRef.current = true;
      sounds.tap();
      haptics.light();
      try {
        const url = getFeedUrl(tabId, 1);
        const data = await fetcher<FeedPost[] | { posts: FeedPost[] }>(url);
        const rawPosts: FeedPost[] = Array.isArray(data) ? data : data?.posts || [];

        if (rawPosts.length > 0) {
          const newItems: LoopDeckItem[] = rawPosts.map((p) => ({ type: "POST", post: p }));
          setItems(newItems);
          setActiveIndex(0);
          activeIndexRef.current = 0;
          setPage(1);
          if (containerRef.current) {
            containerRef.current.scrollTo({ top: 0, behavior: "smooth" });
          }
          if (newItems[0]?.type === "POST") {
            const targetUrl = `/post/${newItems[0].post.id}`;
            if (typeof window !== "undefined" && window.location.pathname !== targetUrl) {
              window.history.replaceState(null, "", targetUrl);
            }
          }
        } else {
          // Fallback to general feed if tab-specific filter yields no results
          const fallback = await fetcher<FeedPost[] | { posts: FeedPost[] }>(
            `/api/feed?page=1&limit=15&sort=latest&scope=GLOBAL`
          );
          const fbPosts: FeedPost[] = Array.isArray(fallback) ? fallback : fallback?.posts || [];
          if (fbPosts.length > 0) {
            const newItems: LoopDeckItem[] = fbPosts.map((p) => ({ type: "POST", post: p }));
            setItems(newItems);
            setActiveIndex(0);
            activeIndexRef.current = 0;
            setPage(1);
            if (containerRef.current) {
              containerRef.current.scrollTo({ top: 0, behavior: "smooth" });
            }
            if (newItems[0]?.type === "POST") {
              const targetUrl = `/post/${newItems[0].post.id}`;
              if (typeof window !== "undefined" && window.location.pathname !== targetUrl) {
                window.history.replaceState(null, "", targetUrl);
              }
            }
          }
        }
      } catch {
        // ignore
      }
    },
    [getFeedUrl]
  );

  // Keyboard navigation (ArrowDown, ArrowUp, J, K)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (selectedPostForComments) return;
      const activeTag = (document.activeElement?.tagName || "").toLowerCase();
      if (activeTag === "input" || activeTag === "textarea") return;

      if (e.key === "ArrowDown" || e.key.toLowerCase() === "j") {
        e.preventDefault();
        hasUserInteractedRef.current = true;
        scrollToIndex(activeIndexRef.current + 1);
      } else if (e.key === "ArrowUp" || e.key.toLowerCase() === "k") {
        e.preventDefault();
        hasUserInteractedRef.current = true;
        scrollToIndex(activeIndexRef.current - 1);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [scrollToIndex, selectedPostForComments]);

  // Deterministic scroll position sync (detects snapped page index directly)
  const handleScroll = useCallback(() => {
    if (!containerRef.current || !hasUserInteractedRef.current || isProgrammaticScrollRef.current) return;
    const container = containerRef.current;
    const h = container.clientHeight;
    if (h <= 0) return;
    const newIdx = Math.round(container.scrollTop / h);
    if (newIdx >= 0 && newIdx < items.length && newIdx !== activeIndexRef.current) {
      activeIndexRef.current = newIdx;
      setActiveIndex(newIdx);

      const currentItem = items[newIdx];
      if (currentItem && currentItem.type === "POST") {
        const currentPost = currentItem.post;
        const targetUrl = `/post/${currentPost.id}`;
        if (typeof window !== "undefined" && window.location.pathname !== targetUrl) {
          window.history.replaceState(null, "", targetUrl);
        }
        const author = currentPost.isAnonymous
          ? "Anonymous Student"
          : currentPost.author?.displayName || "Student";
        document.title = `${author}'s Loop | CampusLoop`;
      }

      if (newIdx >= items.length - 2) {
        loadMorePosts();
      }
    }
  }, [items, loadMorePosts]);

  // IntersectionObserver as secondary detector to sync URL when centered
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        // CRITICAL: NEVER update URL or active item on initial mount or hydration before user has interacted!
        if (!hasUserInteractedRef.current || isProgrammaticScrollRef.current) return;

        let bestEntry: IntersectionObserverEntry | null = null;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            if (!bestEntry || entry.intersectionRatio > bestEntry.intersectionRatio) {
              bestEntry = entry;
            }
          }
        }

        if (bestEntry) {
          const indexAttr = bestEntry.target.getAttribute("data-index");
          if (indexAttr !== null) {
            const newIdx = Number.parseInt(indexAttr, 10);
            if (newIdx >= 0 && newIdx < items.length && newIdx !== activeIndexRef.current) {
              activeIndexRef.current = newIdx;
              setActiveIndex(newIdx);

              const currentItem = items[newIdx];
              if (currentItem && currentItem.type === "POST") {
                const currentPost = currentItem.post;
                const targetUrl = `/post/${currentPost.id}`;
                if (typeof window !== "undefined" && window.location.pathname !== targetUrl) {
                  window.history.replaceState(null, "", targetUrl);
                }
                const author = currentPost.isAnonymous
                  ? "Anonymous Student"
                  : currentPost.author?.displayName || "Student";
                document.title = `${author}'s Loop | CampusLoop`;
              }

              if (newIdx >= items.length - 2) {
                loadMorePosts();
              }
            }
          }
        }
      },
      {
        root: container,
        threshold: [0.6, 0.8],
      }
    );

    const elements = container.querySelectorAll("[data-index]");
    for (const el of elements) {
      observer.observe(el);
    }

    return () => observer.disconnect();
  }, [items, loadMorePosts]);

  return (
    <div
      onWheel={handleWheel}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="relative w-full h-full min-h-0 flex flex-col overflow-hidden bg-background"
    >
      {/* ─── Top Header & Subheader Tabs ─── */}
      <header className="shrink-0 z-30 px-4 pt-1 bg-bg">
        {/* Subheader Filter Tabs */}
        <div className="flex items-center justify-between gap-2 border-b border-border">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/feeds"
              className="-ml-2.5 flex min-h-11 min-w-11 items-center justify-center gap-1.5 px-2.5 rounded-full text-xs font-bold text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors shrink-0"
              title="Back to Feeds"
              aria-label="Back to Feed"
            >
              <ArrowLeft className="size-4" aria-hidden />
              <span className="hidden sm:inline">Back to Feed</span>
            </Link>

            <div className="h-4 w-px bg-border/40 hidden sm:block shrink-0" />

            <div className="flex items-center gap-4 sm:gap-5 text-sm font-bold overflow-x-auto no-scrollbar">
              {[
                { id: "for_you", label: "For You" },
                { id: "latest", label: "Latest" },
                { id: "clubs", label: "Clubs" },
                { id: "opportunities", label: "Opportunities" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  aria-pressed={activeTab === tab.id}
                  className={cn(
                    "relative flex h-11 items-center transition-colors cursor-pointer whitespace-nowrap",
                    activeTab === tab.id
                      ? "text-foreground font-bold"
                      : "text-muted-foreground hover:text-foreground font-semibold"
                  )}
                >
                  {tab.label}
                  {activeTab === tab.id && (
                    <span className="absolute bottom-0 inset-x-0 h-[2.5px] rounded-full bg-primary" />
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      {/* ─── Vertical Snap Scroll Deck (Flexible Bounds) ─── */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="flex-1 w-full min-h-0 overflow-y-scroll overscroll-y-contain snap-y snap-mandatory no-scrollbar pb-0"
      >
        {items.map((item, index) => (
          <div
            key={item.type === "POST" ? item.post.id : item.id}
            data-index={index}
            className="w-full h-full snap-start snap-always shrink-0 relative overflow-hidden flex flex-col"
          >
            {item.type === "POST" ? (
              <PostReelCard
                post={item.post}
                currentUserId={currentUserId}
                onOpenComments={(p) => setSelectedPostForComments(p)}
                isActive={index === activeIndex}
              />
            ) : item.type === "USER_SUGGESTIONS" ? (
              <DeckUserSuggestionsCard users={item.users} institutionName={campusName} />
            ) : item.type === "ACADEMIC_DROP" ? (
              <DeckAcademicDropCard resource={item.resource} />
            ) : item.type === "POLL_SPOTLIGHT" ? (
              <PostReelCard
                post={item.post}
                currentUserId={currentUserId}
                onOpenComments={(p) => setSelectedPostForComments(p)}
                isActive={index === activeIndex}
              />
            ) : null}
          </div>
        ))}
      </div>

      {/* ─── Slide-Up Comments Drawer ─── */}
      {selectedPostForComments && (
        <FastCommentsModal
          post={selectedPostForComments}
          isOpen={Boolean(selectedPostForComments)}
          onClose={() => setSelectedPostForComments(null)}
          onCommentCountDelta={(delta) => {
            // The deck item is the single source of the count; apply the change.
            const targetId = selectedPostForComments.id;
            setItems((prev) =>
              prev.map((i) =>
                (i.type === "POST" || i.type === "POLL_SPOTLIGHT") && i.post.id === targetId
                  ? { ...i, post: { ...i.post, commentsCount: Math.max(0, (i.post.commentsCount ?? 0) + delta) } }
                  : i
              )
            );
          }}
        />
      )}

      {/* Guest messaging is handled once by the main app viewer banner. Keeping a second
          floating CTA here obscures the bottom navigation and overlaps reel controls. */}
    </div>
  );
}
