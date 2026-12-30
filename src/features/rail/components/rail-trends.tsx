"use client";

import { Globe, School } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/browser/api";
import { cn } from "@/lib/utils";
import { RAIL_FOCUS, RAIL_MORE, RAIL_ROW, RailSection } from "./rail-section";

const MAX_TRENDS = 5;

type TrendsScope = "CAMPUS" | "GLOBAL";

interface TrendItem {
  category: string;
  topic: string;
  postCount: number;
  formattedCount: string;
  href: string;
}

const SCOPES = [
  { id: "CAMPUS", label: "Campus trends", icon: School },
  { id: "GLOBAL", label: "Global trends", icon: Globe },
] as const satisfies readonly { id: TrendsScope; label: string; icon: typeof School }[];

/** Hashtags people are posting under, for the reader's campus or everywhere. */
export function RailTrends() {
  const [scope, setScope] = useState<TrendsScope>("CAMPUS");
  const { data } = useSWR<{ trends: TrendItem[] }>(`/api/trends?scope=${scope}`, fetcher, {
    revalidateIfStale: true,
    dedupingInterval: 15000,
  });
  const trends = (data?.trends ?? []).slice(0, MAX_TRENDS);

  return (
    <RailSection
      title="What's happening"
      note={trends[0]?.category}
      action={
        <div role="group" aria-label="Trends from" className="flex shrink-0 rounded-full bg-surface-muted p-0.5">
          {SCOPES.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setScope(id)}
              title={label}
              aria-label={label}
              aria-pressed={scope === id}
              className={cn(
                "flex size-8 cursor-pointer items-center justify-center rounded-full transition-ui",
                RAIL_FOCUS,
                scope === id ? "bg-fg text-bg" : "text-fg-muted hover:text-fg"
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
            </button>
          ))}
        </div>
      }
    >
      {trends.length > 0 ? (
        <ul>
          {trends.map((trend) => (
            <li key={trend.topic}>
              <Link href={trend.href} className={cn(RAIL_ROW, "justify-between")}>
                <span className="min-w-0 truncate text-base font-bold text-fg">{trend.topic}</span>
                <span className="shrink-0 text-sm text-fg-subtle tabular-nums">{trend.formattedCount}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-3 text-sm text-fg-muted">
          {data ? "Nothing trending here yet. Add a hashtag to your post to start one." : "Loading trends"}
        </p>
      )}
      <Link href="/explore" className={RAIL_MORE}>
        Show more
      </Link>
    </RailSection>
  );
}
