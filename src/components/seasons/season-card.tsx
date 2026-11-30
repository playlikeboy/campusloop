"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { SEASON_ROUTE } from "@/constants/seasons";
import { daysLeftLabel } from "@/lib/seasons";
import { cn } from "@/lib/utils";
import { useSeason, useSeasonNow } from "./season-provider";

/** Play hub card for the active season. Renders nothing between seasons. */
export function SeasonCard({ className }: { className?: string }) {
  const season = useSeason();
  const now = useSeasonNow();
  if (!season) return null;
  const Emblem = season.emblem;
  return (
    <Link
      href={SEASON_ROUTE}
      className={cn(
        "group flex min-h-18 items-center gap-4 rounded-lg bg-season-field p-4 text-season-field-fg outline-none transition-ui focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
        className
      )}
    >
      <span className="flex size-12 shrink-0 items-center justify-center rounded-md bg-season-field-fg/10">
        <Emblem className="size-8" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-season-field-muted">
          Season ·{" "}
          <span className="text-season-glow">
            {daysLeftLabel(season, now)}
          </span>
        </span>
        <span className="sticker-caption block text-2xl">{season.name}</span>
        <span className="mt-1 block text-sm text-season-field-muted">
          {season.challenges.length} challenges. See how far you are.
        </span>
      </span>
      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-season-field-muted group-hover:text-season-field-fg" />
    </Link>
  );
}
