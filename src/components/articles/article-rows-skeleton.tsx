import { Skeleton } from "@/components/ui/skeleton";

const ROWS = ["a", "b", "c", "d"];

/** Loading state for a sheet of `ArticleCard` rows. */
export function ArticleRowsSkeleton() {
  return (
    <div className="divide-y divide-border board-sheet" aria-busy="true" aria-label="Loading articles">
      {ROWS.map((row) => (
        <div key={row} className="space-y-3 p-4">
          <Skeleton className="h-6 w-40 rounded-full" />
          <Skeleton className="h-6 w-4/5 rounded-sm" />
          <Skeleton className="h-4 w-full rounded-sm" />
          <Skeleton className="h-4 w-2/3 rounded-sm" />
        </div>
      ))}
    </div>
  );
}
