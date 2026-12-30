"use client";

import { Bell, Menu, Plus, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { SeasonLogoEmblem } from "@/features/seasons/components/season-logo-emblem";
import { AnimatedIcon, type IconHandle, useIconHandle } from "@/ui/motion-icon";
import { BrandLogo } from "@/ui/brand-logo";
import { ROUTES } from "@/config/navigation";
import type { ShellProfile } from "@/server/platform/server-cache";
import { useUnreadNotificationsCount } from "@/features/notifications/hooks/use-notifications";
import { cn, getCollegeShortName } from "@/lib/utils";
import { AccountMenu } from "./account-menu";
import { formatCount, HERE_STICKER, isPathActive, navPress } from "@/features/shell/lib/nav-utils";
import { PointsChip } from "./points-chip";

interface AppTopBarProps {
  profile?: ShellProfile;
  collegeName?: string;
  isAdmin?: boolean;
  /** Shows the phone-only Post button (signed in, not a preview account). */
  canPost?: boolean;
  onOpenDrawer: () => void;
  onOpenSearch: () => void;
}

const iconButton =
  "relative flex size-11 shrink-0 items-center justify-center rounded-full text-fg-muted transition-ui hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95";

/**
 * Top bar: menu + logo (mobile), search, Loop Points, Post (mobile),
 * notifications, then your avatar (every size; on phones it replaced the You
 * tab). Signed out, Sign in takes the avatar's place. It is a solid strip of
 * the board, so sheets slide under it.
 */
export function AppTopBar({
  profile,
  collegeName,
  isAdmin,
  canPost,
  onOpenDrawer,
  onOpenSearch,
}: AppTopBarProps) {
  const pathname = usePathname() || ROUTES.home;
  const unreadCount = useUnreadNotificationsCount();
  const campus =
    collegeName && collegeName !== "Viewer Mode"
      ? getCollegeShortName({ name: collegeName }) || collegeName
      : null;
  const notificationsActive = isPathActive(pathname, ROUTES.notifications);
  const menuIcon = useIconHandle();
  const searchIcon = useIconHandle();
  const desktopSearchIcon = useIconHandle();
  const postIcon = useIconHandle();
  const bellIcon = useIconHandle();
  useRingOnNewNotification(unreadCount, bellIcon.ref);

  return (
    <header className="sticky top-0 z-[var(--z-sticky-nav)] border-b border-border bg-bg pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-14 max-w-[var(--container)] items-center gap-1 px-[var(--gutter)] lg:h-16 lg:gap-2">
        <button
          type="button"
          onClick={() => {
            navPress();
            onOpenDrawer();
          }}
          {...menuIcon.handlers}
          className={cn(iconButton, "-ml-2.5 lg:hidden")}
          aria-label="Open menu"
        >
          <AnimatedIcon
            icon={Menu}
            animation="nudge-right"
            animateOnHover={false}
            ref={menuIcon.ref}
            size={20}
            aria-hidden="true"
          />
        </button>

        <div className="flex min-w-0 items-center gap-2 lg:hidden">
          <span className="relative inline-flex shrink-0">
            {/* Under 375px the avatar needs the room: the mark stays, the wordmark steps out. */}
            <BrandLogo href={ROUTES.home} size="sm" className="max-[374px]:[&>span]:hidden" />
            <SeasonLogoEmblem size="sm" />
          </span>
          {campus && <span className="hidden truncate text-sm text-fg-muted sm:inline">{campus}</span>}
        </div>

        <button
          type="button"
          onClick={() => {
            navPress();
            onOpenSearch();
          }}
          {...desktopSearchIcon.handlers}
          className="hidden h-11 w-full max-w-md items-center gap-2.5 rounded-full bg-surface px-4 text-sm text-fg-subtle shadow-xs transition-ui hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:flex"
          aria-label="Search people, posts and colleges"
        >
          <AnimatedIcon
            icon={Search}
            animateOnHover={false}
            ref={desktopSearchIcon.ref}
            size={16}
            className="shrink-0"
            aria-hidden="true"
          />
          <span className="flex-1 text-left">Search people, posts, colleges</span>
          <kbd className="rounded-sm bg-surface-muted px-1.5 py-0.5 font-mono text-xs text-fg-subtle">
            Ctrl K
          </kbd>
        </button>

        <div className="ml-auto flex items-center gap-0.5 lg:gap-1">
          <button
            type="button"
            onClick={() => {
              navPress();
              onOpenSearch();
            }}
            {...searchIcon.handlers}
            className={cn(iconButton, "lg:hidden")}
            aria-label="Search"
          >
            <AnimatedIcon
              icon={Search}
              animateOnHover={false}
              ref={searchIcon.ref}
              size={20}
              aria-hidden="true"
            />
          </button>

          {/* Phones give this slot to Post and the avatar; points stay in the avatar menu and on your profile. */}
          {profile && (
            <PointsChip points={profile.points ?? 0} className={cn(canPost && "hidden min-[480px]:flex")} />
          )}

          {canPost && (
            // 44px tap target, 36px visible disc: it sits level with the 20px line icons
            // instead of filling the bar, and mr-1 keeps it clear of the bell.
            <Link
              href={ROUTES.newPost}
              prefetch
              onClick={navPress}
              aria-label="Create a post"
              {...postIcon.handlers}
              className="group flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none lg:hidden"
            >
              <span className="flex size-9 items-center justify-center rounded-full bg-brand text-brand-fg transition-ui group-hover:bg-brand-hover group-focus-visible:ring-2 group-focus-visible:ring-ring group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-bg group-active:scale-95">
                <AnimatedIcon
                  icon={Plus}
                  animation="spin"
                  animateOnHover={false}
                  ref={postIcon.ref}
                  size={18}
                  className="[&_svg]:[stroke-width:2.5]"
                  aria-hidden="true"
                />
              </span>
            </Link>
          )}

          {/* Notifications are for members: signed-out visitors get Sign in instead. */}
          {profile && (
            <Link
              href={ROUTES.notifications}
              prefetch
              onClick={navPress}
              {...bellIcon.handlers}
              className={cn(iconButton, notificationsActive && cn(HERE_STICKER, "hover:bg-fg hover:text-bg"))}
              aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
              aria-current={notificationsActive ? "page" : undefined}
            >
              <AnimatedIcon
                icon={Bell}
                animation="bell"
                animateOnHover={false}
                ref={bellIcon.ref}
                size={20}
                aria-hidden="true"
              />
              {unreadCount > 0 && (
                <span
                  // Anchored to the bell glyph's top-right (icon is 20px in a 44px button), ring = bar colour.
                  className="pointer-events-none absolute left-1/2 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[0.625rem] font-bold tabular-nums leading-none text-brand-fg ring-2 ring-bg"
                  aria-hidden="true"
                >
                  {formatCount(unreadCount)}
                </span>
              )}
            </Link>
          )}

          {profile ? (
            // -mr-1.5 lets the 44px target use the gutter so the bar fits 360px; the 32px photo stays inside it.
            <div className="-mr-1.5 lg:mr-0">
              <AccountMenu profile={profile} campus={campus} isAdmin={isAdmin} />
            </div>
          ) : (
            <Link
              href="/sign-in"
              className="ml-1 inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-full bg-brand px-4 text-sm font-semibold text-brand-fg transition-ui hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

/** Ring the bell once when the unread count goes up (not on first load). */
function useRingOnNewNotification(count: number, ref: React.RefObject<IconHandle | null>) {
  const previous = useRef<number | null>(null);
  useEffect(() => {
    if (previous.current !== null && count > previous.current) ref.current?.startAnimation();
    previous.current = count;
  }, [count, ref]);
}
