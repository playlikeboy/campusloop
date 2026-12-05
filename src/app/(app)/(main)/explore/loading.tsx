import { ExploreHomeSkeleton } from "@/components/explore/explore-home";
import { Skeleton } from "@/components/ui/skeleton";

/** Same frame as ExploreClient: title row, pinned search field, then the dashboard skeleton. */
export default function ExploreLoading() {
  return (
    <div className="mx-auto w-full max-w-5xl pt-4 pb-28 lg:pb-12">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <Skeleton className="h-7 w-28 rounded-sm sm:h-8" />
      </div>
      <div className="py-2">
        <Skeleton className="h-12 w-full rounded-full" />
      </div>
      <div className="mt-3">
        <ExploreHomeSkeleton />
      </div>
    </div>
  );
}
