import { Skeleton } from "./skeleton";

// ──────── 2. Post sheet skeleton (same box model as FeedCard) ────────

function SinglePostSkeleton({ hasMedia }: { hasMedia?: boolean }) {
  return (
    <div className="board-sheet space-y-3 px-4 pt-4 pb-3 select-none sm:px-5">
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 shrink-0 rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3.5 w-32 rounded-full" />
          <Skeleton className="h-3 w-24 rounded-full" />
        </div>
      </div>
      <div className="space-y-2.5 pt-1">
        <Skeleton className="h-4 w-full rounded-full" />
        <Skeleton className="h-4 w-5/6 rounded-full" />
        <Skeleton className="h-4 w-2/3 rounded-full" />
      </div>
      {hasMedia && <Skeleton className="h-52 w-full rounded-lg" />}
      <div className="flex gap-2 pt-1">
        <Skeleton className="h-9 w-16 rounded-full" />
        <Skeleton className="h-9 w-20 rounded-full" />
      </div>
    </div>
  );
}

// ──────── 3. Feed Skeleton (Initial Page Load) ────────

export function FeedSkeleton() {
  return (
    <div className="board-stack">
      <SinglePostSkeleton />
      <SinglePostSkeleton hasMedia />
      <SinglePostSkeleton />
      <SinglePostSkeleton />
    </div>
  );
}

// ──────── 3b. Confessions Feed Skeleton ────────

export function ConfessionsFeedSkeleton() {
  return (
    <div className="board-stack">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="board-sheet dark space-y-3 px-4 pt-4 pb-3 select-none sm:px-5">
          <div className="flex items-center gap-3">
            <Skeleton className="size-6 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-24 rounded-full" />
              <Skeleton className="h-3 w-32 rounded-full" />
            </div>
          </div>
          <Skeleton className="h-5 w-full rounded-full" />
          <Skeleton className="h-5 w-2/3 rounded-full" />
          <div className="flex gap-2 pt-1">
            <Skeleton className="h-9 w-16 rounded-full" />
            <Skeleton className="h-9 w-20 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

// ──────── 4. Infinite Scroll Loading Skeletons ────────

export function FeedLoadingMoreSkeleton() {
  return (
    <div className="divide-y divide-border/30 select-none py-1 animate-in fade-in duration-200">
      <SinglePostSkeleton />
      <SinglePostSkeleton />
    </div>
  );
}

// ──────── 6. Profile Skeleton (Twitter / X Header + Feed) ────────

export function ProfileSkeleton() {
  return (
    <div className="mx-auto min-h-dvh w-full max-w-2xl select-none">
      {/* Sticky Header */}
      <div className="sticky top-0 z-30 bg-background px-4 py-2.5 flex items-center gap-4">
        <Skeleton className="size-8 rounded-full" />
        <div className="space-y-1">
          <Skeleton className="h-4 w-28 rounded-md" />
          <Skeleton className="h-3 w-16 rounded-md" />
        </div>
      </div>

      {/* Banner & Avatar Bar */}
      <div className="relative">
        <Skeleton className="h-36 sm:h-44 w-full rounded-none" />
        <div className="px-4 flex justify-between items-end -mt-12 relative z-10">
          <Skeleton className="size-24 sm:size-28 rounded-full border-4 border-background" />
          <Skeleton className="h-8 w-24 rounded-full" />
        </div>
      </div>

      {/* Bio Info */}
      <div className="px-4 pt-3 pb-4 space-y-3">
        <div className="space-y-1">
          <Skeleton className="h-5 w-36 rounded-full" />
          <Skeleton className="h-3.5 w-24 rounded-full" />
        </div>

        <div className="space-y-1.5 pt-1">
          <Skeleton className="h-3.5 w-3/4 rounded-md" />
          <Skeleton className="h-3.5 w-1/2 rounded-md" />
        </div>

        <div className="flex items-center gap-4 pt-1">
          <Skeleton className="h-3 w-28 rounded-full" />
          <Skeleton className="h-3 w-24 rounded-full" />
        </div>

        <div className="flex items-center gap-4 pt-1">
          <Skeleton className="h-3.5 w-20 rounded-full" />
          <Skeleton className="h-3.5 w-20 rounded-full" />
          <Skeleton className="h-3.5 w-20 rounded-full" />
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-4 text-center py-3 px-2">
        <Skeleton className="h-4 w-12 mx-auto rounded-full" />
        <Skeleton className="h-4 w-12 mx-auto rounded-full" />
        <Skeleton className="h-4 w-16 mx-auto rounded-full" />
        <Skeleton className="h-4 w-14 mx-auto rounded-full" />
      </div>

      {/* Posts Stream */}
      <FeedSkeleton />
    </div>
  );
}

// ──────── 7. Notifications Skeleton (Twitter / X Style) ────────

export function NotificationsSkeleton() {
  return (
    <div className="mx-auto w-full max-w-2xl select-none max-sm:-mx-[var(--gutter)] max-sm:w-auto">
      <div className="space-y-3 px-4 pt-4 pb-3 sm:px-1">
        <Skeleton className="h-8 w-44 rounded-md" />
        <div className="flex gap-2 overflow-hidden">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-9 w-20 shrink-0 rounded-full" />
          ))}
        </div>
      </div>
      <div className="board-bleed">
        <div className="board-sheet divide-y divide-border overflow-hidden">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="flex items-start gap-3 px-4 py-3">
              <Skeleton className="size-11 shrink-0 rounded-full" />
              <div className="flex-1 space-y-2 pt-1">
                <Skeleton className="h-4 w-3/4 rounded-full" />
                <Skeleton className="h-3 w-1/4 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ──────── 8. Communities Skeleton ────────

export function CommunitySkeleton() {
  return (
    <div className="divide-y divide-border/25 p-4 select-none">
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <div key={i} className="flex items-center justify-between gap-3 py-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <Skeleton className="size-11 rounded-full shrink-0" />
            <div className="space-y-1.5 flex-1 min-w-0">
              <Skeleton className="h-4 w-36 rounded-full" />
              <Skeleton className="h-3 w-24 rounded-full" />
              <Skeleton className="h-3 w-4/5 rounded-md" />
            </div>
          </div>
          <Skeleton className="h-7 w-16 rounded-full shrink-0" />
        </div>
      ))}
    </div>
  );
}

// ──────── 9. Colleges Hub Directory Skeleton ────────

export function CollegesSkeleton() {
  return (
    <div className="max-w-4xl mx-auto w-full p-4 space-y-4 select-none">
      <div className="flex items-center justify-between">
        <Skeleton className="h-7 w-44 rounded-xl" />
        <Skeleton className="h-7 w-28 rounded-full" />
      </div>
      <Skeleton className="h-10 w-full rounded-full" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 pt-2">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="rounded-2xl border border-border/30 bg-muted/10 p-4 space-y-3">
            <div className="flex items-center gap-3">
              <Skeleton className="size-11 rounded-full shrink-0" />
              <div className="space-y-1.5 flex-1 min-w-0">
                <Skeleton className="h-4 w-full rounded-full" />
                <Skeleton className="h-2.5 w-20 rounded-full" />
              </div>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-border/25">
              <Skeleton className="h-3 w-16 rounded-full" />
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ──────── 15. Hashtag Topic Hub Skeleton ────────

export function HashtagFeedSkeleton() {
  return (
    <div className="-mx-[var(--gutter)] pb-24 select-none sm:mx-auto sm:max-w-2xl">
      <div className="space-y-4 px-4 pt-16 pb-4 sm:px-1">
        <div className="flex items-center gap-3">
          <Skeleton className="size-12 rounded-md" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-7 w-44 rounded-md" />
            <Skeleton className="h-3.5 w-32 rounded-full" />
          </div>
        </div>
        <Skeleton className="h-11 w-full rounded-full" />
      </div>
      <div className="board-bleed">
        <FeedSkeleton />
      </div>
    </div>
  );
}

// ──────── 16. Secret Crush Vault Skeleton ────────

export function SecretCrushSkeleton() {
  return (
    <div className="w-full max-w-lg mx-auto px-4 py-5 space-y-5 select-none pb-24">
      {/* Hero Vault Box */}
      <div className="rounded-3xl border border-border/50 bg-card p-6 text-center space-y-3 shadow-sm">
        <Skeleton className="size-14 mx-auto rounded-2xl" />
        <Skeleton className="h-5 w-40 mx-auto rounded-lg" />
        <Skeleton className="h-3.5 w-60 mx-auto rounded-md" />
      </div>

      {/* Search Input */}
      <Skeleton className="h-11 w-full rounded-2xl" />

      {/* Crush Slots */}
      <div className="space-y-3 pt-2">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="flex items-center justify-between p-3.5 board-sheet"
          >
            <div className="flex items-center gap-3">
              <Skeleton className="size-11 rounded-full shrink-0" />
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-32 rounded-md" />
                <Skeleton className="h-3 w-20 rounded-md" />
              </div>
            </div>
            <Skeleton className="size-9 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}
