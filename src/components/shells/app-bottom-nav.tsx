"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type MouseEvent, useEffect, useRef } from "react";
import useSWR from "swr";
import type { IconHandle } from "@/components/ui/motion-icon";
import { MOBILE_BOTTOM_ITEMS, type NavItem, ROUTES } from "@/constants/navigation";
import { cn } from "@/lib/utils";
import { NavIcon } from "./nav-icons";
import { formatCount, HERE_STICKER, isPathActive, navPress, shouldHideBottomNav } from "./nav-utils";

interface AppBottomNavProps {
  /** Hide Chat for preview accounts and signed-out visitors. */
  restricted?: boolean;
}

interface InboxRow {
  unreadCount?: number;
  isMuted?: boolean;
}

/** Same key and payload as the inbox (messenger-view), so SWR shares one request. */
const inboxFetcher = async (url: string): Promise<InboxRow[]> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Inbox ${res.status}`);
  return res.json();
};

/** Conversations with unread messages, muted ones left out. */
function useUnreadChats(enabled: boolean) {
  const { data } = useSWR<InboxRow[]>(enabled ? "/api/chat" : null, inboxFetcher, {
    refreshInterval: 60_000,
    dedupingInterval: 20_000,
    revalidateOnFocus: true,
  });
  if (!Array.isArray(data)) return 0;
  return data.filter((c) => (c.unreadCount ?? 0) > 0 && !c.isMuted).length;
}

export function isBottomTabActive(pathname: string, item: NavItem) {
  return (
    isPathActive(pathname, item.href) || Boolean(item.match?.some((href) => isPathActive(pathname, href)))
  );
}

/**
 * Mobile tab bar: Courses, Notes, Feed, Chat (no Chat for guests). Your profile
 * lives on the avatar in the top bar.
 *
 * Every tab has the same anatomy, so nothing moves when the selection changes:
 * a 24px icon at one stroke weight inside a 64x32 slot, then an 11px label.
 * The active tab gets the ink "you are here" sticker, which slides between
 * slots, and aria-current. Chat carries the unread count
 * on the icon's top-right corner.
 */
export function AppBottomNav({ restricted }: AppBottomNavProps) {
  const pathname = usePathname() || ROUTES.home;
  const hidden = shouldHideBottomNav(pathname);
  const unreadChats = useUnreadChats(!restricted);
  const items = MOBILE_BOTTOM_ITEMS.filter((item) => !(restricted && item.href === ROUTES.chat));

  const activeIndex = items.findIndex((item) => isBottomTabActive(pathname, item));

  return (
    <nav
      aria-label="Primary"
      inert={hidden}
      className={cn(
        "fixed inset-x-0 bottom-0 z-[var(--z-sticky-nav)] border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] lg:hidden",
        "transition-[translate,visibility] duration-[var(--dur-slow)] ease-out",
        hidden && "invisible translate-y-full"
      )}
    >
      <div className="relative mx-auto h-[var(--nav-mobile-h)] max-w-lg px-1">
        {activeIndex >= 0 && <ActivePill index={activeIndex} count={items.length} />}
        <ul
          className="relative grid h-full items-stretch"
          style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
        >
          {items.map((item, index) => (
            <BottomTab
              key={item.href}
              item={item}
              active={index === activeIndex}
              exact={pathname === item.href || (item.href === ROUTES.home && pathname === "/")}
              badge={item.href === ROUTES.chat ? unreadChats : 0}
            />
          ))}
        </ul>
      </div>
    </nav>
  );
}

/**
 * The "you are here" sticker. One element that slides from tab to tab. It
 * repeats the tab's own layout (slot, gap, label line) so it lands on the slot.
 */
function ActivePill({ index, count }: { index: number; count: number }) {
  return (
    <span
      aria-hidden="true"
      className="absolute inset-y-0 left-1 flex flex-col items-center justify-center gap-1 transition-transform duration-[var(--dur-slow)] ease-spring"
      style={{ width: `calc((100% - 0.5rem) / ${count})`, transform: `translateX(${index * 100}%)` }}
    >
      <span className={cn("h-8 w-16 max-w-full rounded-full", HERE_STICKER)} />
      <span className="h-[0.6875rem]" />
    </span>
  );
}

interface BottomTabProps {
  item: NavItem;
  active: boolean;
  /** On the tab's own page (not a sub page): a second tap scrolls to the top. */
  exact: boolean;
  badge: number;
}

function BottomTab({ item, active, exact, badge }: BottomTabProps) {
  const iconRef = useRef<IconHandle>(null);
  const wasActive = useRef(active);

  // Play once when the tab becomes active (tap, back button, deep link inside the tab).
  useEffect(() => {
    if (active && !wasActive.current) iconRef.current?.startAnimation();
    wasActive.current = active;
  }, [active]);

  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    navPress();
    iconRef.current?.startAnimation();
    if (active && exact && window.scrollY > 0) {
      event.preventDefault();
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    }
  };

  const label = badge > 0 ? `${item.label}, ${badge} unread` : item.label;

  return (
    <li className="min-w-0">
      <Link
        href={item.href}
        prefetch
        onClick={onClick}
        aria-label={label}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group flex h-full min-h-11 w-full touch-manipulation select-none flex-col items-center justify-center gap-1 rounded-md transition-colors",
          "focus-visible:outline-none [-webkit-tap-highlight-color:transparent]",
          active ? "text-fg" : "text-fg-muted hover:text-fg"
        )}
      >
        <span
          className={cn(
            "relative flex h-8 w-16 max-w-full items-center justify-center rounded-full transition-transform duration-150 group-active:scale-90",
            "group-focus-visible:ring-2 group-focus-visible:ring-ring"
          )}
        >
          <NavIcon
            ref={iconRef}
            href={item.href}
            icon={item.icon}
            size={24}
            strokeWidth={2}
            className={cn("relative transition-colors", active && "text-bg")}
          />
          {badge > 0 && (
            <span
              aria-hidden="true"
              // Sits on the icon's top-right corner: icon is 24px centred in the slot.
              className="absolute left-[calc(50%+0.375rem)] top-0 flex h-[1.125rem] min-w-[1.125rem] -translate-y-0.5 items-center justify-center rounded-full bg-danger px-1 text-[0.625rem] font-bold tabular-nums leading-none text-danger-fg ring-2 ring-surface"
            >
              {formatCount(badge)}
            </span>
          )}
        </span>
        <span
          className={cn(
            "max-w-full truncate px-0.5 text-[0.6875rem] leading-none tracking-[-0.01em]",
            active ? "font-semibold" : "font-medium"
          )}
        >
          {item.label}
        </span>
      </Link>
    </li>
  );
}
