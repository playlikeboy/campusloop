"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import useSWR from "swr";
import { CaptionTabMark, captionTabClass } from "@/ui/caption-tab";
import { fetcher } from "@/lib/browser/api";
import { haptics } from "@/lib/browser/haptics";
import { sounds } from "@/lib/browser/sounds";
import { formatCount } from "@/features/shell/lib/nav-utils";

interface ProfilesResponse {
  meta?: { likesYouCount?: number };
}

const TABS = [
  {
    href: "/matching",
    label: "Discover",
    match: (p: string) => p === "/matching" || p === "/matching/discover",
  },
  {
    href: "/matching/likes",
    label: "Likes",
    match: (p: string) => p.startsWith("/matching/likes"),
  },
  {
    href: "/matching/matches",
    label: "Matches",
    match: (p: string) => p.startsWith("/matching/matches"),
  },
  {
    href: "/matching/requests",
    label: "Crush",
    match: (p: string) => p.startsWith("/matching/requests"),
  },
  {
    href: "/matching/settings",
    label: "Settings",
    match: (p: string) => p.startsWith("/matching/settings") || p.startsWith("/matching/filters"),
  },
];

/** Campus Match title and section tabs. Crush pink is fenced to this surface. */
export function MatchSubHeader() {
  const pathname = usePathname() || "/matching";
  const { data } = useSWR<ProfilesResponse>("/api/dating/profiles", fetcher, {
    revalidateOnFocus: true,
    dedupingInterval: 10000,
  });
  const likesYouCount = data?.meta?.likesYouCount ?? 0;

  return (
    <div className="mx-auto mb-2 w-full max-w-lg">
      <div className="space-y-1 pt-3">
        <h1 className="text-3xl text-fg">Campus Match</h1>
        <p className="text-sm text-fg-muted">18+ only. Only signed-in students see your profile.</p>
      </div>
      <nav
        aria-label="Campus Match"
        className="no-scrollbar -mx-[var(--gutter)] flex gap-5 overflow-x-auto px-[var(--gutter)] sm:mx-0 sm:px-0"
      >
        {TABS.map((tab) => {
          const active = tab.match(pathname);
          const showCount = tab.href === "/matching/likes" && likesYouCount > 0;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              prefetch
              onClick={() => {
                sounds.tap();
                haptics.light();
              }}
              aria-current={active ? "page" : undefined}
              className={captionTabClass(active)}
            >
              {tab.label}
              {showCount && (
                <span
                  className="flex h-5 min-w-5 items-center justify-center rounded-full bg-crush px-1.5 font-body text-xs font-semibold tracking-normal text-crush-fg tabular-nums"
                  aria-label={`${likesYouCount} new likes`}
                >
                  {formatCount(likesYouCount)}
                </span>
              )}
              {active && <CaptionTabMark className="bg-crush" />}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
