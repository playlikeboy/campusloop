"use client";

import { Bookmark, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import useSWRInfinite from "swr/infinite";
import { BOARD_COLUMN } from "@/features/shell/components/board-page";
import { Button } from "@/ui/button";
import { Chip } from "@/ui/chip";
import { EmptyState } from "@/ui/empty-state";
import { FeedCard } from "@/features/feed/components/feed-card";
import { useProfile } from "@/features/session/hooks/use-profile";
import { Input } from "@/ui/input";
import { FeedSkeleton } from "@/ui/skeleton-card";
import type { FeedPost } from "@/lib/feed/feed-post";
import { fetcher } from "@/lib/browser/api";
import { cn } from "@/lib/utils";

const CATEGORIES: { id: string; label: string; keywords?: string[] }[] = [
  { id: "ALL", label: "All" },
  { id: "HOSTEL", label: "Hostel & food", keywords: ["hostel", "mess", "food", "room", "canteen"] },
  {
    id: "PLACEMENTS",
    label: "Placements",
    keywords: ["placement", "intern", "package", "ctc", "interview", "salary"],
  },
  {
    id: "ACADEMICS",
    label: "Studies",
    keywords: ["exam", "professor", "cgpa", "assignment", "attendance", "notes"],
  },
  { id: "CONFESSIONS", label: "Confessions", keywords: ["confession", "crush", "secret", "anonymous"] },
];

interface SavedApiResponse {
  posts: FeedPost[];
  page: number;
  limit: number;
  hasMore: boolean;
}

/** Posts you bookmarked. Search and a few quick filters, then the list. */
export function SavedClient() {
  const { profile } = useProfile();
  const [category, setCategory] = useState("ALL");
  const [query, setQuery] = useState("");
  const { data, isLoading, isValidating, size, setSize, mutate, error } = useSWRInfinite<SavedApiResponse>(
    (index, previous) => (previous && !previous.hasMore ? null : `/api/posts/saved?page=${index + 1}`),
    fetcher,
    { revalidateOnFocus: true }
  );
  const posts = useMemo(
    () => Array.from(new Map(data?.flatMap((page) => page.posts).map((post) => [post.id, post])).values()),
    [data]
  );
  const hasMore = Boolean(data?.at(-1)?.hasMore);
  const isLoadingMore = isValidating && size > (data?.length ?? 0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const keywords = CATEGORIES.find((c) => c.id === category)?.keywords;
    return posts.filter((post) => {
      const body = post.body.toLowerCase();
      if (
        q &&
        !(
          body.includes(q) ||
          post.author?.displayName?.toLowerCase().includes(q) ||
          post.author?.username?.toLowerCase().includes(q) ||
          post.institution?.name?.toLowerCase().includes(q)
        )
      )
        return false;
      return !keywords || keywords.some((kw) => body.includes(kw));
    });
  }, [posts, query, category]);

  const filtering = Boolean(query) || category !== "ALL";

  return (
    <div className={cn(BOARD_COLUMN, "max-w-2xl pb-28")}>
      <header className="sticky top-(--app-bar-h) z-20 space-y-3 bg-bg px-4 pt-3 pb-3 sm:px-0">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-3xl text-fg">Saved</h1>
          {posts.length > 0 && (
            <span className="text-sm text-fg-muted tabular-nums">
              {posts.length}
              {hasMore && "+"} {posts.length === 1 ? "post" : "posts"}
            </span>
          )}
        </div>
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle"
          />
          <Input
            type="search"
            aria-label="Search saved posts"
            placeholder="Search saved posts"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="no-scrollbar flex gap-2 overflow-x-auto" aria-label="Filter saved posts">
          {CATEGORIES.map((c) => (
            <Chip
              key={c.id}
              size="sm"
              className="shrink-0"
              selected={category === c.id}
              onSelectedChange={() => setCategory(c.id)}
            >
              {c.label}
            </Chip>
          ))}
        </div>
      </header>

      <div className="board-stack">
        {error && !data ? (
          <EmptyState
            bordered
            icon={Bookmark}
            title="Couldn't load saved posts"
            description="Your saves are safe. Check your connection and try again."
            action={<Button onClick={() => void mutate()}>Try again</Button>}
          />
        ) : isLoading ? (
          <FeedSkeleton />
        ) : filtered.length > 0 ? (
          filtered.map((post) => <FeedCard key={post.id} post={{ ...post, isSaved: true }} currentUserId={profile?.id} />)
        ) : filtering ? (
          <EmptyState
            bordered
            icon={Search}
            title="Nothing matches"
            description="Try another word or filter."
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setQuery("");
                  setCategory("ALL");
                }}
              >
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            bordered
            icon={Bookmark}
            title="No saved posts yet"
            description="Hit the bookmark on any post and it lives here."
            action={
              <Button asChild>
                <Link href="/feeds">Go to your feed</Link>
              </Button>
            }
          />
        )}

        {hasMore && (
          <div className="flex justify-center py-2">
            <Button
              variant="secondary"
              loading={isLoadingMore}
              onClick={() => void (error ? mutate() : setSize(size + 1))}
            >
              {error ? "Couldn't load more. Try again" : "Load more"}
            </Button>
          </div>
        )}

        {!isLoading && !error && (
          <p className="pt-2 text-center text-sm text-fg-muted">
            Looking for notes?{" "}
            <Link
              href="/academics/study-material/saved"
              className="inline-flex min-h-11 items-center font-semibold text-brand-text hover:underline"
            >
              See saved study material
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
