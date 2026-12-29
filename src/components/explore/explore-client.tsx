"use client";

import { WifiOff } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import useSWR from "swr";
import { HomeTabs } from "@/app/(app)/(main)/feeds/home-tabs";
import { ExploreHeader, ExploreSearchField } from "@/components/explore/explore-header";
import { ExploreHome, ExploreHomeSkeleton } from "@/components/explore/explore-home";
import { UnifiedSearchView } from "@/components/explore/unified-search-view";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { fetcher } from "@/lib/api";
import type { ExploreHome as ExploreHomeData, ExploreScope } from "@/lib/explore/types";
import type { SearchApiResponse, SearchCategoryFilter, SearchScope } from "@/lib/search/types";

interface ExploreClientProps {
  initialQuery?: string;
  initialScope?: SearchScope;
  initialType?: SearchCategoryFilter;
}

const toExploreScope = (s: string | null | undefined): ExploreScope =>
  s === "INDIA" || s === "GLOBAL" ? "INDIA" : "CAMPUS";

export function ExploreClient({ initialQuery = "", initialScope = "CAMPUS", initialType = "ALL" }: ExploreClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();

  const query = (searchParams.get("q") ?? initialQuery).trim();
  const scope = toExploreScope(searchParams.get("scope")?.toUpperCase() ?? initialScope);
  const urlType = (searchParams.get("type") ?? initialType).toUpperCase() as SearchCategoryFilter;
  const [filter, setFilter] = useState<SearchCategoryFilter>(urlType);
  useEffect(() => setFilter(urlType), [urlType]);

  const updateUrl = useCallback(
    (next: { q?: string; scope?: ExploreScope; type?: SearchCategoryFilter }) => {
      const q = (next.q ?? query).trim();
      const s = next.scope ?? scope;
      const t = next.type ?? filter;
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (s !== "CAMPUS") params.set("scope", s);
      if (q && t !== "ALL") params.set("type", t.toLowerCase());
      const qs = params.toString();
      startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
    },
    [filter, pathname, query, router, scope]
  );

  // Results for /explore?q=… (the search sheet's "See all results").
  const searchKey = query
    ? `/api/search?q=${encodeURIComponent(query)}&scope=${scope}&type=${filter}`
    : null;
  const search = useSWR<SearchApiResponse>(searchKey, fetcher, { dedupingInterval: 4000, keepPreviousData: true });

  // The Explore dashboard.
  const homeKey = query ? null : `/api/explore/home?scope=${scope}`;
  const home = useSWR<ExploreHomeData>(homeKey, fetcher, {
    dedupingInterval: 30_000,
    revalidateOnFocus: false,
    keepPreviousData: true,
  });
  const { mutate: mutateHome } = home;

  // Pull to refresh (AppPullToRefresh) fires this after revalidating SWR; ask past the server's minute cache.
  useEffect(() => {
    if (!homeKey) return;
    const onRefresh = () => {
      void mutateHome(fetcher<ExploreHomeData>(`${homeKey}&fresh=1`), { revalidate: false });
    };
    window.addEventListener("campusloop:refresh", onRefresh);
    return () => window.removeEventListener("campusloop:refresh", onRefresh);
  }, [homeKey, mutateHome]);

  const data = home.data;

  return (
    <div className="mx-auto w-full max-w-5xl pt-2 pb-28 lg:pt-4 lg:pb-12">
      <HomeTabs active="explore" className="-mx-[var(--gutter)] mb-2" />
      <ExploreHeader
        scope={data?.scope ?? scope}
        onScopeChange={(s) => updateUrl({ scope: s })}
        collegeName={data?.viewer.collegeName ?? null}
      />
      <ExploreSearchField query={query} />

      <div className="mt-3">
        {query ? (
          <UnifiedSearchView
            query={query}
            data={search.data}
            isLoading={search.isLoading}
            error={search.error}
            activeFilter={filter}
            onFilterChange={(t) => {
              setFilter(t);
              updateUrl({ type: t });
            }}
            onQueryChange={(q) => updateUrl({ q })}
          />
        ) : home.error && !data ? (
          <EmptyState
            role="alert"
            size="compact"
            bordered
            icon={WifiOff}
            title="Couldn't load Explore"
            description="Check your internet, then try again."
            action={
              <Button variant="secondary" size="sm" onClick={() => void mutateHome()}>
                Try again
              </Button>
            }
          />
        ) : data ? (
          <ExploreHome data={data} />
        ) : (
          <ExploreHomeSkeleton />
        )}
      </div>
    </div>
  );
}
