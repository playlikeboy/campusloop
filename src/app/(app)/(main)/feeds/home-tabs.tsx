"use client";

import { Calendar, Gamepad2, Ghost, Home, Users } from "lucide-react";
import Link from "next/link";
import { HERE_STICKER, navPress } from "@/components/shells/nav-utils";
import { ScrollRail } from "@/components/ui/scroll-rail";
import { cn } from "@/lib/utils";

const HOME_TABS = [
  { id: "feed", href: "/feeds", label: "Feed", icon: Home },
  { id: "confessions", href: "/confessions", label: "Confessions", icon: Ghost },
  { id: "communities", href: "/communities", label: "Communities", icon: Users },
  { id: "play", href: "/play", label: "Play", icon: Gamepad2 },
  // Events has no bottom tab, so Home's rail keeps it one tap away.
  { id: "events", href: "/events", label: "Events", icon: Calendar },
] as const;

export type HomeTabId = (typeof HOME_TABS)[number]["id"];

/**
 * Chip row at the top of Home: the feed, confessions, communities, Play and
 * Events live side by side. From 1024px the sidebar lists the same five places,
 * so the row steps aside.
 */
export function HomeTabs({ active, className }: { active: HomeTabId; className?: string }) {
  return (
    <ScrollRail as="nav" aria-label="Home" className={cn("py-2 lg:hidden", className)}>
      {HOME_TABS.map((tab) => {
        const selected = tab.id === active;
        const Icon = tab.icon;
        return (
          <Link
            key={tab.id}
            href={tab.href}
            prefetch
            onClick={navPress}
            aria-current={selected ? "page" : undefined}
            className={cn(
              "inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-medium transition-ui",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg active:scale-[0.97]",
              selected
                ? HERE_STICKER
                : "bg-surface text-fg-muted hover:bg-surface-muted hover:text-fg"
            )}
          >
            <Icon className="hidden size-4 min-[400px]:block" aria-hidden="true" />
            {tab.label}
          </Link>
        );
      })}
    </ScrollRail>
  );
}
