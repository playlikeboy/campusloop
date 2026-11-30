"use client";

import { ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { SEASON_ROUTE, SEASON_STORAGE } from "@/constants/seasons";
import { daysLeftLabel } from "@/lib/seasons";
import { cn } from "@/lib/utils";
import { useSeason, useSeasonNow } from "./season-provider";

/**
 * One calm row at the top of the home feed: emblem, title, days left, a link to
 * the season page and a dismiss button. Dismissal is kept per season in
 * localStorage; the boot script hides a dismissed banner before first paint
 * (`html[data-season-banner="off"] .season-banner`), so nothing jumps.
 */
export function SeasonBanner({ className }: { className?: string }) {
  const season = useSeason();
  const now = useSeasonNow();
  if (!season) return null;
  const Emblem = season.emblem;

  function dismiss() {
    if (!season) return;
    try {
      localStorage.setItem(SEASON_STORAGE.bannerPrefix + season.id, "1");
    } catch {
      // Storage blocked: it stays hidden for this visit only.
    }
    document.documentElement.setAttribute("data-season-banner", "off");
  }

  return (
    <aside aria-label={`${season.name} season`} className={cn("season-banner flex items-stretch bg-brand-subtle", className)}>
      <Link
        href={SEASON_ROUTE}
        className="group flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 pl-4 pr-1 outline-none transition-ui focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-surface text-brand-text">
          <Emblem className="size-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm leading-snug font-bold text-fg">{season.copy.bannerTitle}</span>
          <span className="block text-sm leading-snug text-fg-muted">
            {season.copy.bannerText}{" "}
            <span className="font-semibold whitespace-nowrap text-brand-text">
              {daysLeftLabel(season, now)}
            </span>
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-fg-subtle group-hover:text-fg" />
      </Link>
      <button
        type="button"
        onClick={dismiss}
        aria-label={`Hide the ${season.name} banner`}
        className="flex w-11 shrink-0 cursor-pointer items-center justify-center text-fg-muted outline-none transition-ui hover:text-fg focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </aside>
  );
}
