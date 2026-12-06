import { FeedSkeleton } from "@/components/ui/skeleton-card";

export default function FeedsLoading() {
  return (
    <div className="-mx-[var(--gutter)] flex justify-center gap-8 sm:mx-auto sm:w-full sm:max-w-[1020px]">
      <div
        className="min-h-dvh w-full max-w-[640px] select-none border-border sm:border-x"
        aria-busy="true"
      >
        <span className="sr-only">Loading your feed</span>
        <div className="h-12 border-b border-border" />
        <FeedSkeleton />
      </div>
      <div className="hidden w-[340px] shrink-0 lg:block" />
    </div>
  );
}
