import { FeedSkeleton } from "@/components/ui/skeleton-card";

export default function FeedsLoading() {
  return (
    <div className="-mx-[var(--gutter)] flex justify-center gap-8 sm:mx-auto sm:w-full sm:max-w-[1020px]">
      <div
        className="board-bleed board-stack min-h-dvh w-full max-w-[640px] select-none"
        aria-busy="true"
      >
        <span className="sr-only">Loading your feed</span>
        <div className="h-14" />
        <FeedSkeleton />
      </div>
      <div className="hidden w-[340px] shrink-0 lg:block" />
    </div>
  );
}
