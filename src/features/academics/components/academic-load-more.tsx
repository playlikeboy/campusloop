import { Button } from "@/ui/button";
import { Spinner } from "@/ui/spinner";

interface AcademicLoadMoreProps {
  setNode: (node: HTMLDivElement | null) => void;
  isLoading: boolean;
  isEnd: boolean;
  hasError: boolean;
  onRetry: () => void;
}

/** End of an endless list: loading, a failed page with a retry, or the end. */
export function AcademicLoadMore({ setNode, isLoading, isEnd, hasError, onRetry }: AcademicLoadMoreProps) {
  return (
    <div ref={setNode} className="flex min-h-16 items-center justify-center py-6">
      {isLoading ? (
        <span className="flex items-center gap-2 text-sm text-fg-muted">
          <Spinner size="sm" />
          Loading more
        </span>
      ) : hasError ? (
        <Button variant="secondary" onClick={onRetry}>
          Couldn't load more. Try again
        </Button>
      ) : isEnd ? (
        <span className="text-sm text-fg-subtle">You've seen everything here.</span>
      ) : null}
    </div>
  );
}
