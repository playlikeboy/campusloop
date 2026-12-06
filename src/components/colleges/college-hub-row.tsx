"use client";

import { BadgeCheck, MapPin, Trophy } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { CollegeCrest } from "./college-crest";
import { CountryBadge } from "./country-badge";
import { collegePlace } from "@/lib/country";

export interface CollegeItem {
  id: string;
  slug?: string | null;
  name: string;
  state: string | null;
  district: string | null;
  website: string | null;
  yearOfEstablishment: number | null;
  aisheCode: string;
  logoUrl?: string | null;
  bannerUrl?: string | null;
  nirfRank?: number | null;
  description?: string | null;
  websiteDomain?: string | null;
  postCount?: number;
  country?: string | null;
  /** ISO alpha-2; a country badge shows for colleges outside India. */
  countryCode?: string | null;
  /** True only when the college has a verified student email domain. Rows show the mint sticker for it. */
  verified?: boolean;
}

/** One college as a list row: crest, name, place and email domain. */
export function CollegeHubRow({
  college,
  rank,
  trailing,
  mobileMeta,
}: {
  college: CollegeItem;
  /** Optional standings position. */
  rank?: number;
  trailing?: React.ReactNode;
  /** Shown under the location on phones instead of `trailing`, so the name keeps the full width. */
  mobileMeta?: React.ReactNode;
}) {
  const location = collegePlace(college, { badged: true });

  return (
    <Link
      href={`/college/${college.slug || college.id}`}
      className="group flex min-h-16 items-center gap-3 px-4 py-3 transition-ui hover:bg-surface-muted"
    >
      {typeof rank === "number" && (
        <span
          className={cn(
            "w-6 shrink-0 text-center font-display font-bold tabular-nums",
            rank <= 3 ? "text-brand-text" : "text-fg-subtle"
          )}
        >
          {rank}
        </span>
      )}

      <CollegeCrest name={college.name} logoUrl={college.logoUrl} size="md" />

      <div className="min-w-0 flex-1">
        <h3 className="line-clamp-2 font-semibold leading-snug text-fg group-hover:text-brand-text">
          {college.name}
          {college.verified ? (
            <BadgeCheck
              className="ml-1 inline size-4 align-[-3px] text-verified-text"
              aria-label="Verified college"
            />
          ) : null}
        </h3>

        <p className="mt-0.5 flex items-center gap-1.5 truncate text-sm text-fg-muted">
          <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
          {location && <span className="truncate">{location}</span>}
          <CountryBadge code={college.countryCode} name={college.country} />
          {college.nirfRank ? (
            <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold">
              <Trophy className="size-3" aria-hidden="true" />
              NIRF {college.nirfRank}
            </span>
          ) : null}
          {college.websiteDomain ? (
            <span className="hidden shrink-0 font-mono text-xs sm:inline">@{college.websiteDomain}</span>
          ) : null}
        </p>
        {mobileMeta && <p className="mt-0.5 truncate text-xs text-fg-subtle sm:hidden">{mobileMeta}</p>}
      </div>

      {trailing && (
        <div className={cn("shrink-0 pl-2 text-right", mobileMeta ? "hidden sm:block" : undefined)}>{trailing}</div>
      )}
    </Link>
  );
}
