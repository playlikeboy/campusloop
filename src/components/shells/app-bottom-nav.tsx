"use client";

import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type MouseEvent, type Ref, useEffect, useImperativeHandle, useRef } from "react";
import useSWR from "swr";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import type { IconHandle } from "@/components/ui/animated-icon";
import { MOBILE_BOTTOM_ITEMS, type NavItem, ROUTES } from "@/constants/navigation";
import { cn, initialOf } from "@/lib/utils";
import { BOTTOM_NAV_ICON_OVERRIDES, NavIcon } from "./nav-icons";
import { formatCount, isPathActive, navPress, shouldHideBottomNav } from "./nav-utils";

interface AppBottomNavProps {
  /** Hide Chat for preview accounts and signed-out visitors. */
  restricted?: boolean;
  /** Kept for callers; the You tab always opens /profile, which is your own page. */
  username?: string | null;
  /** Signed-in avatar for the You tab. Falls back to the person icon. */
  avatarUrl?: string | null;
  displayName?: string | null;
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

function isItemActive(pathname: string, item: NavItem) {
  return isPathActive(pathname, item.href) || Boolean(item.match?.some((href) => isPathActive(pathname, href)));
}

/**
 * Mobile tab bar: Home, Events, Learn, Chat, You.
 * A pill slides to the active tab, icons play their animation on tap and when
 * they become active, Chat shows unread conversations, and You shows your photo.
 */
export function AppBottomNav({ restricted, avatarUrl, displayName }: AppBottomNavProps) {
  const pathname = usePathname() || ROUTES.home;
  const hidden = shouldHideBottomNav(pathname);
  const unreadChats = useUnreadChats(!restricted);
  const items = MOBILE_BOTTOM_ITEMS.filter((item) => !(restricted && item.href === ROUTES.chat));

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence initial={false}>
        {!hidden && (
          <motion.nav
            key="bottom-nav"
            aria-label="Primary"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 520, damping: 42, mass: 0.8 }}
            className="fixed inset-x-0 bottom-0 z-[var(--z-sticky-nav)] border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] shadow-[0_-1px_12px_-6px_rgb(0_0_0/0.12)] lg:hidden"
          >
            <ul
              className="mx-auto grid h-[var(--nav-mobile-h)] max-w-lg items-stretch"
              style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
            >
              {items.map((item) => (
                <BottomTab
                  key={item.href}
                  item={item}
                  active={isItemActive(pathname, item)}
                  exact={pathname === item.href || (item.href === ROUTES.home && pathname === "/")}
                  badge={item.href === ROUTES.chat ? unreadChats : 0}
                  avatarUrl={item.href === ROUTES.profile ? avatarUrl : undefined}
                  displayName={displayName}
                />
              ))}
            </ul>
          </motion.nav>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}

interface BottomTabProps {
  item: NavItem;
  active: boolean;
  /** On the tab's own page (not a sub page): a second tap scrolls to the top. */
  exact: boolean;
  badge: number;
  avatarUrl?: string | null;
  displayName?: string | null;
}

function BottomTab({ item, active, exact, badge, avatarUrl, displayName }: BottomTabProps) {
  const iconRef = useRef<IconHandle>(null);
  const reduceMotion = useReducedMotion();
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
      window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    }
  };

  const label = badge > 0 ? `${item.label}, ${badge} unread` : item.label;
  const showAvatar = Boolean(avatarUrl);

  return (
    <li className="min-w-0">
      <Link
        href={item.href}
        prefetch
        onClick={onClick}
        aria-label={label}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group flex h-full min-h-11 w-full touch-manipulation select-none flex-col items-center justify-center gap-1 text-[0.6875rem] leading-none transition-colors",
          "focus-visible:outline-none [-webkit-tap-highlight-color:transparent]",
          active ? "font-semibold text-brand-text" : "font-medium text-fg-muted hover:text-fg"
        )}
      >
        <span
          className={cn(
            "relative flex h-8 w-14 items-center justify-center rounded-full transition-transform duration-150 group-active:scale-90",
            "group-focus-visible:ring-2 group-focus-visible:ring-ring"
          )}
        >
          {active && (
            <motion.span
              layoutId="bottom-nav-pill"
              aria-hidden="true"
              className="absolute inset-0 rounded-full bg-brand-subtle"
              transition={{ type: "spring", stiffness: 500, damping: 38 }}
            />
          )}
          {showAvatar ? (
            <AvatarIcon ref={iconRef} src={avatarUrl ?? ""} name={displayName} active={active} />
          ) : (
            <NavIcon
              ref={iconRef}
              href={item.href}
              icon={item.icon}
              size={22}
              active={active}
              override={BOTTOM_NAV_ICON_OVERRIDES[item.href]}
              className="relative"
            />
          )}
          {badge > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-1 left-1/2 ml-1.5 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full bg-brand px-1 text-[0.625rem] font-bold tabular-nums leading-none text-brand-fg ring-2 ring-surface"
            >
              {formatCount(badge)}
            </span>
          )}
        </span>
        <span className="max-w-full truncate px-0.5">{item.label}</span>
      </Link>
    </li>
  );
}

/** Your photo as the You tab, ringed when active. Pops on tap like the other icons. */
function AvatarIcon({
  ref,
  src,
  name,
  active,
}: {
  ref: Ref<IconHandle>;
  src: string;
  name?: string | null;
  active: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const spanRef = useRef<HTMLSpanElement>(null);
  useImperativeHandle(
    ref,
    () => ({
      startAnimation: () => {
        if (reduceMotion) return;
        spanRef.current?.animate(
          [
            { transform: "scale(1)" },
            { transform: "scale(0.86)" },
            { transform: "scale(1.08)" },
            { transform: "scale(1)" },
          ],
          { duration: 360, easing: "ease-out" }
        );
      },
      stopAnimation: () => {},
    }),
    [reduceMotion]
  );

  return (
    <span
      ref={spanRef}
      className={cn(
        "relative inline-flex rounded-full ring-offset-1 ring-offset-surface transition-shadow",
        active ? "ring-2 ring-brand" : "ring-1 ring-border"
      )}
    >
      <Avatar className="size-6 after:hidden">
        <AvatarImage src={src} alt="" />
        <AvatarFallback className="bg-surface-muted text-[0.625rem] font-semibold text-fg">
          {initialOf(name ?? "", "U")}
        </AvatarFallback>
      </Avatar>
    </span>
  );
}
