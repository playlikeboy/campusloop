"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { BOARD_COLUMN, BOARD_INSET } from "@/features/shell/components/board-page";
import { Button } from "@/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/ui/tabs";
import type { FeedPost } from "@/lib/feed/feed-post";
import type { InstitutionEmailFormat } from "@/lib/account/student-email-domains";
import { cn } from "@/lib/utils";
import { type CollegeAcademicResourceItem, CollegeAcademicsView } from "./college-academics-view";
import { CollegeClubsView } from "./college-clubs-view";
import { CollegeFeedPanel } from "./college-feed-panel";
import { type AllowedDomainItem, CollegeHeroHeader } from "./college-hero-header";
import { CollegeLeaderboardPodium } from "./college-leaderboard-podium";
import { CollegeRealityScorecard } from "./college-reality-scorecard";

interface StudentItem {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  points?: number | null;
  course?: string | null;
  branch?: string | null;
  year?: number | null;
  headline?: string | null;
}

interface NearbyCollege {
  id: string;
  name: string;
  slug: string;
  district?: string | null;
  state?: string | null;
  studentsCount: number;
}

interface CollegeHubClientProps {
  college: {
    id: string;
    slug: string;
    name: string;
    state?: string | null;
    district?: string | null;
    country?: string | null;
    countryCode?: string | null;
    website?: string | null;
    websiteDomain?: string | null;
    yearOfEstablishment?: number | null;
    aisheCode?: string | null;
    locationType?: string | null;
    logoUrl?: string | null;
    bannerUrl?: string | null;
    nirfRank?: number | null;
    description?: string | null;
  };
  allowedDomains: AllowedDomainItem[];
  emailFormatInfo?: InstitutionEmailFormat | null;
  initialPosts: FeedPost[];
  academics?: CollegeAcademicResourceItem[];
  students: StudentItem[];
  relatedColleges?: NearbyCollege[];
  currentUserId?: string;
  isEnrolledHere: boolean;
  isVerifiedCollege?: boolean;
  trendingTags: string[];
  /** Total published posts for the college (the feed loads them page by page). */
  postCount?: number;
  noteCount?: number;
  /** Server-rendered facts, FAQ and nearby colleges shown under the tabs. */
  children?: React.ReactNode;
}

type TabType = "feed" | "academics" | "students" | "clubs" | "info";
const PAGE_SIZE = 20;

export function CollegeHubClient({
  college,
  allowedDomains,
  emailFormatInfo,
  initialPosts,
  academics = [],
  students,
  currentUserId,
  isEnrolledHere,
  isVerifiedCollege = false,
  trendingTags,
  postCount,
  noteCount,
  children,
}: CollegeHubClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabType>("feed");

  const [posts, setPosts] = useState<FeedPost[]>(initialPosts);
  // 0: the server list and the feed API order posts differently, so scrolling
  // starts at the API's first page and the merge below drops duplicates.
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(initialPosts.length >= PAGE_SIZE);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [sentinelNode, setSentinelNode] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    setPosts(initialPosts);
    setHasMore(initialPosts.length >= PAGE_SIZE);
  }, [initialPosts]);

  const loadMorePosts = useCallback(async () => {
    if (isLoadingMore || !hasMore) return;
    setIsLoadingMore(true);
    setLoadMoreFailed(false);
    const nextPage = page + 1;
    try {
      const res = await fetch(`/api/feed?institutionId=${college.id}&page=${nextPage}&limit=${PAGE_SIZE}`);
      if (!res.ok) throw new Error("Failed to fetch more posts");
      const newPosts = (await res.json()) as FeedPost[];
      if (newPosts.length < PAGE_SIZE) setHasMore(false);
      setPosts((prev) => {
        const existingIds = new Set(prev.map((p) => p.id));
        return [...prev, ...newPosts.filter((p) => !existingIds.has(p.id))];
      });
      setPage(nextPage);
    } catch {
      // There may be more. Wait for a tap instead of retrying on a dead connection.
      setLoadMoreFailed(true);
    } finally {
      setIsLoadingMore(false);
    }
  }, [isLoadingMore, hasMore, page, college.id]);

  const loadMorePostsRef = useRef(loadMorePosts);
  useEffect(() => {
    loadMorePostsRef.current = loadMorePosts;
  }, [loadMorePosts]);

  useEffect(() => {
    if (!sentinelNode || !hasMore || loadMoreFailed || activeTab !== "feed") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !isLoadingMore) loadMorePostsRef.current();
      },
      { threshold: 0.2, rootMargin: "250px" }
    );
    observer.observe(sentinelNode);
    return () => observer.disconnect();
  }, [sentinelNode, hasMore, isLoadingMore, loadMoreFailed, activeTab]);

  function handleAskSenior() {
    router.push(`/post/new?type=QUESTION&text=${encodeURIComponent("#AskSeniors ")}`);
  }

  const shortName = college.name.split(",")[0];

  return (
    <div className={cn(BOARD_COLUMN, "min-h-dvh max-w-3xl space-y-2 pb-24 sm:space-y-3")}>
      <CollegeHeroHeader
        college={college}
        allowedDomains={allowedDomains}
        studentCount={students.length}
        postsCount={postCount ?? posts.length}
        academicsCount={noteCount ?? academics.length}
        isEnrolledHere={isEnrolledHere}
        isVerifiedCollege={isVerifiedCollege}
        isSignedIn={Boolean(currentUserId)}
        onAskSeniorClick={handleAskSenior}
      />

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabType)} className="min-w-0 gap-2">
        <div className="sticky top-(--app-bar-h) z-20 bg-bg">
          <TabsList
            variant="line"
            aria-label="College sections"
            className={cn(BOARD_INSET, "no-scrollbar w-full overflow-x-auto")}
          >
            <TabsTrigger value="feed">Posts</TabsTrigger>
            <TabsTrigger value="academics">Notes</TabsTrigger>
            <TabsTrigger value="students">Students</TabsTrigger>
            <TabsTrigger value="clubs">Clubs</TabsTrigger>
            <TabsTrigger value="info">About</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="feed">
          <CollegeFeedPanel
            posts={posts}
            collegeSlug={college.slug}
            shortName={shortName}
            trendingTags={trendingTags}
            currentUserId={currentUserId}
            hasMore={hasMore}
            isLoadingMore={isLoadingMore}
            sentinelRef={setSentinelNode}
            onRetry={loadMoreFailed ? loadMorePosts : undefined}
          />
        </TabsContent>
        <TabsContent value="academics">
          <CollegeAcademicsView collegeName={college.name} collegeSlug={college.slug} resources={academics} />
        </TabsContent>
        <TabsContent value="students">
          <CollegeLeaderboardPodium students={students} collegeName={college.name} />
        </TabsContent>
        <TabsContent value="clubs">
          <CollegeClubsView collegeName={college.name} />
        </TabsContent>
        <TabsContent value="info">
          <CollegeRealityScorecard
            collegeName={college.name}
            collegeSlug={college.slug}
            allowedDomains={allowedDomains}
            studentCount={students.length}
            nirfRank={college.nirfRank}
            description={college.description}
            emailFormat={emailFormatInfo}
            onAskSeniorClick={currentUserId ? handleAskSenior : undefined}
          />
        </TabsContent>
      </Tabs>

      {!currentUserId && (
        <section className="flex flex-col gap-3 board-sheet p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <h2 className="text-lg font-bold text-fg">Study at {shortName}?</h2>
            <p className="text-sm text-fg-muted">
              Join free to post, vote and chat. Verify with your college email
              {allowedDomains[0] ? ` (@${allowedDomains[0].domain})` : ""} to get the verified badge.
            </p>
          </div>
          <Button asChild className="shrink-0">
            <Link
              href={`/sign-up?college=${college.slug}${allowedDomains[0] ? `&domain=${allowedDomains[0].domain}` : ""}`}
            >
              Join free
            </Link>
          </Button>
        </section>
      )}

      {children}
    </div>
  );
}
