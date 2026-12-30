"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CommunityLinks } from "@/features/growth/components/community-links";
import { RailPeers } from "@/features/rail/components/rail-peers";
import { RAIL_FOCUS, RAIL_ROW, RailSection } from "@/features/rail/components/rail-section";
import { RailTrends } from "@/features/rail/components/rail-trends";
import { SearchAutocomplete } from "@/features/search/components/search-autocomplete";
import { OTHER_PRODUCTS, productBadge } from "@/config/products";
import { SOCIAL_LINKS } from "@/config/socials";
import { useScrollIsolation } from "@/ui/hooks/use-scroll-isolation";
import { cn } from "@/lib/utils";

/** Campus apps and betas first; the full list lives on /products. */
const SIDEBAR_PRODUCTS = OTHER_PRODUCTS.filter((p) => p.group === "campus").slice(0, 5);

const PAGE_LINKS = [
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/safety", label: "Safety" },
  { href: "/about", label: "About" },
];

const OUTSIDE_LINKS = [
  { href: "https://dsaloop.campusloop.space", label: "DSALoop" },
  { href: "https://baby.campusloop.space", label: "baby" },
  { href: SOCIAL_LINKS.instagram.url, label: "Instagram" },
  { href: SOCIAL_LINKS.telegram.url, label: "Telegram" },
  { href: SOCIAL_LINKS.linkedin.url, label: "LinkedIn" },
  { href: SOCIAL_LINKS.x.url, label: "X" },
  { href: SOCIAL_LINKS.bluesky.url, label: "Bluesky" },
];

const FOOTER_LINK = cn("inline-flex min-h-6 items-center rounded-xs underline-offset-4 hover:text-fg hover:underline", RAIL_FOCUS);

/** Desktop column beside the feed: search, trends, people, community and our other apps. */
export function RightSidebar({ className }: { className?: string } = {}) {
  const router = useRouter();
  const scrollRef = useScrollIsolation<HTMLElement>();

  function handleSearchSubmit(query: string) {
    const q = query.trim();
    if (!q) return;

    const tag = q.startsWith("#") ? q.replace(/^#+/, "").trim() : "";
    if (tag) {
      router.push(`/hashtag/${encodeURIComponent(tag.toLowerCase())}`);
      return;
    }
    router.push(`/explore?q=${encodeURIComponent(q)}`);
  }

  return (
    <aside
      ref={scrollRef}
      className={cn(
        "no-scrollbar sticky top-[calc(var(--app-bar-h)+1rem)] h-[calc(100dvh-var(--app-bar-h)-2rem)] w-full space-y-3 overflow-y-auto overscroll-contain p-px pb-16 text-fg select-none",
        className
      )}
    >
      <SearchAutocomplete placeholder="Search CampusLoop..." onSubmit={handleSearchSubmit} />

      <RailTrends />
      <RailPeers />

      <RailSection title="Join the community" note="Students from every college, on Telegram.">
        <CommunityLinks placement="feed_rail" stacked showConnect className="px-4 pt-1 pb-3" />
      </RailSection>

      <RailSection
        title="More apps from us"
        action={
          <Link
            href="/products"
            className={cn(
              "inline-flex min-h-9 shrink-0 items-center rounded-xs text-sm font-semibold text-brand-text underline-offset-4 hover:underline",
              RAIL_FOCUS
            )}
          >
            See all
          </Link>
        }
      >
        <ul>
          {SIDEBAR_PRODUCTS.map((app) => {
            const AppIcon = app.icon;
            const badge = productBadge(app);
            return (
              <li key={app.id}>
                <a href={app.href} target="_blank" rel="noopener noreferrer" className={RAIL_ROW}>
                  <AppIcon className="size-5 shrink-0 text-fg" aria-hidden="true" />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-fg">{app.name}</span>
                      {badge && <span className="shrink-0 text-xs font-medium text-fg-subtle">{badge}</span>}
                    </span>
                    <span className="block truncate text-sm text-fg-muted">{app.tagline}</span>
                  </span>
                  <ArrowUpRight className="size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              </li>
            );
          })}
        </ul>
      </RailSection>

      <footer className="flex flex-wrap items-center gap-x-3 px-4 pt-1 text-xs text-fg-subtle">
        {PAGE_LINKS.map((link) => (
          <Link key={link.href} href={link.href} className={FOOTER_LINK}>
            {link.label}
          </Link>
        ))}
        {OUTSIDE_LINKS.map((link) => (
          <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer" className={FOOTER_LINK}>
            {link.label}
          </a>
        ))}
        <span className="inline-flex min-h-6 items-center">&copy; {new Date().getFullYear()} CampusLoop</span>
      </footer>
    </aside>
  );
}
