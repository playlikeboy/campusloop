"use client";

import { ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { cn } from "@/lib/utils";

interface PaginationProps {
  page: number;
  totalPages: number;
  pageParam?: string;
  className?: string;
}

export function Pagination({
  page,
  totalPages,
  pageParam = "page",
  className,
}: PaginationProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();

  const safeTotal = Math.max(1, totalPages);
  const safePage = Math.min(Math.max(1, page), safeTotal);

  const items = useMemo<(number | "ellipsis")[]>(() => {
    if (safeTotal <= 7) {
      return Array.from({ length: safeTotal }, (_, index) => index + 1);
    }
    if (safePage <= 4) return [1, 2, 3, 4, 5, "ellipsis", safeTotal];
    if (safePage >= safeTotal - 3) {
      return [1, "ellipsis", safeTotal - 4, safeTotal - 3, safeTotal - 2, safeTotal - 1, safeTotal];
    }
    return [1, "ellipsis", safePage - 1, safePage, safePage + 1, "ellipsis", safeTotal];
  }, [safePage, safeTotal]);

  function goTo(nextPage: number) {
    const target = Math.min(Math.max(1, nextPage), safeTotal);
    if (target === safePage) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set(pageParam, String(target));
    const query = params.toString();
    router.replace(query ? pathname + "?" + query : pathname, { scroll: true });
  }

  if (safeTotal <= 1) return null;

  const focusRing =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg";
  const stepButton = cn(
    "inline-flex items-center justify-center rounded-md bg-surface-muted text-fg-muted transition-colors hover:bg-surface-sunken hover:text-fg disabled:pointer-events-none disabled:opacity-35",
    focusRing
  );

  return (
    <nav aria-label="Pagination" className={className}>
      {/* Phones: Prev / "Page X of Y" / Next, each target at least 44 px. */}
      <div className="flex items-center justify-between gap-2 sm:hidden">
        <button
          type="button"
          onClick={() => goTo(safePage - 1)}
          disabled={safePage === 1}
          aria-label="Previous page"
          className={cn(stepButton, "h-11 min-w-11 gap-1 px-3 text-sm font-semibold")}
        >
          <ChevronLeft className="size-4" aria-hidden />
          Prev
        </button>
        <p className="text-sm font-medium text-fg-muted tabular-nums">
          Page {safePage} of {safeTotal}
        </p>
        <button
          type="button"
          onClick={() => goTo(safePage + 1)}
          disabled={safePage === safeTotal}
          aria-label="Next page"
          className={cn(stepButton, "h-11 min-w-11 gap-1 px-3 text-sm font-semibold")}
        >
          Next
          <ChevronRight className="size-4" aria-hidden />
        </button>
      </div>

      {/* Larger screens: the full row of page buttons. */}
      <div className="hidden items-center justify-center gap-2 sm:flex">
        <button
          type="button"
          onClick={() => goTo(safePage - 1)}
          disabled={safePage === 1}
          aria-label="Go to previous page"
          className={cn(stepButton, "h-9 min-w-9 px-2")}
        >
          <ChevronLeft className="size-4" aria-hidden />
        </button>

        {items.map((item, index) =>
          item === "ellipsis" ? (
            <span
              key={"ellipsis-" + index}
              aria-hidden="true"
              className="inline-flex h-9 w-8 items-center justify-center text-muted-foreground"
            >
              <MoreHorizontal className="size-4" />
            </span>
          ) : (
            <button
              key={item}
              type="button"
              onClick={() => goTo(item)}
              aria-current={item === safePage ? "page" : undefined}
              aria-label={"Go to page " + item}
              className={cn(
                "inline-flex h-9 min-w-9 items-center justify-center rounded-md px-2 text-xs font-bold transition-colors",
                focusRing,
                item === safePage
                  ? "bg-brand text-brand-fg"
                  : "bg-surface-muted text-fg-muted hover:bg-surface-sunken hover:text-fg"
              )}
            >
              {item}
            </button>
          )
        )}

        <button
          type="button"
          onClick={() => goTo(safePage + 1)}
          disabled={safePage === safeTotal}
          aria-label="Go to next page"
          className={cn(stepButton, "h-9 min-w-9 px-2")}
        >
          <ChevronRight className="size-4" aria-hidden />
        </button>
      </div>
    </nav>
  );
}
