"use client";

import { Search, X } from "lucide-react";
import Link from "next/link";
import { openSearchSheet } from "@/components/search/global-search-modal";
import { CollegeScopeControl } from "@/components/ui/college-scope-control";
import { ROUTES } from "@/constants/navigation";
import type { ExploreScope } from "@/lib/explore/types";
import { cn } from "@/lib/utils";

interface ExploreHeaderProps {
  scope: ExploreScope;
  onScopeChange: (scope: ExploreScope) => void;
  /** Full college name; the scope switch is hidden without one (signed out, no college yet). */
  collegeName: string | null;
}

/** Title row: "Explore" and the My college / All colleges switch. */
export function ExploreHeader({ scope, onScopeChange, collegeName }: ExploreHeaderProps) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3">
      <h1 className="font-display text-2xl leading-none font-extrabold tracking-tight text-fg sm:text-3xl">Explore</h1>
      {collegeName && (
        <CollegeScopeControl<ExploreScope>
          value={scope}
          onChange={onScopeChange}
          values={{ campus: "CAMPUS", all: "INDIA" }}
          collegeName={collegeName}
          aria-label="Show Explore for"
          className="w-56 max-w-[62%] sm:w-64"
        />
      )}
    </div>
  );
}

/**
 * The search field pinned under the top bar. It is a button that opens the
 * app's search sheet, so Explore and the top bar share one search: same
 * recent searches, same full-screen sheet on phones, no second dropdown.
 * It must be a direct child of the page column for `sticky` to hold.
 */
export function ExploreSearchField({ query }: { query: string }) {
  return (
    <div className="sticky top-[calc(3.5rem+1px+env(safe-area-inset-top))] z-(--z-sticky) -mx-[var(--gutter)] bg-bg px-[var(--gutter)] py-2 lg:top-[calc(4rem+1px)]">
      <div className="relative">
        <button
          type="button"
          onClick={() => openSearchSheet(query)}
          aria-label={query ? `Search: ${query}. Change search` : "Search people, posts, colleges and tags"}
          className={cn(
            "flex h-12 w-full cursor-text items-center gap-3 rounded-full border border-border bg-surface pr-12 pl-4 text-left text-base transition-ui hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            query ? "text-fg" : "text-fg-subtle"
          )}
        >
          <Search className="size-5 shrink-0 text-fg-subtle" aria-hidden="true" />
          <span className="truncate">{query || "Search people, posts, #tags"}</span>
        </button>
        {query && (
          <Link
            href={ROUTES.explore}
            aria-label="Clear search"
            className="absolute top-1/2 right-1 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-fg-subtle transition-ui hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" aria-hidden="true" />
          </Link>
        )}
      </div>
    </div>
  );
}
