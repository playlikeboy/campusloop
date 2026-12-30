"use client";

import { Plus, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatedIcon, useIconHandle } from "@/ui/motion-icon";
import { Avatar, AvatarFallback, AvatarImage } from "@/ui/avatar";
import { SeasonLogoEmblem } from "@/features/seasons/components/season-logo-emblem";
import { BrandLogo } from "@/ui/brand-logo";
import { DESKTOP_NAV_SECTIONS, type NavItem, ROUTES, withCampusItems } from "@/config/navigation";
import { useUnreadChats } from "@/features/chat/hooks/use-unread-chats";
import type { ShellProfile } from "@/server/platform/server-cache";
import { cn, getAvatarUrl, initialOf } from "@/lib/utils";
import { NavIcon } from "./nav-icons";
import { formatCount, HERE_STICKER, isPathActive, navPress, profileHref } from "@/features/shell/lib/nav-utils";

interface AppSidebarProps {
  profile?: ShellProfile;
  isAdmin?: boolean;
  isViewer?: boolean;
}

const rowClass =
  "flex min-h-11 items-center gap-3 rounded-md px-3.5 text-[0.9375rem] transition-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Desktop-only persistent sidebar (>= 1024px): Home, Events, Learn, Chat, You,
 * one Post button, your profile. It is printed on the board itself, with no
 * panel of its own, so the open section's sticker is the only thing raised.
 */
export function AppSidebar({ profile, isAdmin, isViewer }: AppSidebarProps) {
  const pathname = usePathname() || ROUTES.home;
  const avatar = profile ? getAvatarUrl(profile.avatarUrl, profile.username) : "";
  const postIcon = useIconHandle();
  const unreadChats = useUnreadChats(Boolean(profile));

  return (
    <aside
      aria-label="Sidebar"
      className="sticky top-0 hidden h-dvh w-[var(--nav-desktop-w)] shrink-0 flex-col bg-bg lg:flex"
    >
      <div className="flex h-16 shrink-0 items-center px-6">
        <span className="relative inline-flex shrink-0">
          <BrandLogo href={ROUTES.home} size="md" />
          <SeasonLogoEmblem size="md" />
        </span>
      </div>

      <nav aria-label="Main" className="no-scrollbar flex-1 overflow-y-auto px-3 py-2">
        {!isViewer && profile && (
          <Link
            href={ROUTES.newPost}
            prefetch
            onClick={navPress}
            {...postIcon.handlers}
            className="sticker-caption mb-5 flex h-13 w-full items-center justify-center gap-2 rounded-md bg-brand text-xl text-brand-fg shadow-sticker transition-ui hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg active:scale-[0.98]"
          >
            <AnimatedIcon
              icon={Plus}
              animation="spin"
              animateOnHover={false}
              ref={postIcon.ref}
              size={20}
              className="[&_svg]:[stroke-width:2.5]"
              aria-hidden="true"
            />
            Post
          </Link>
        )}

        <div className="space-y-4">
          {withCampusItems(DESKTOP_NAV_SECTIONS, profile?.campusOpen).map((section) => {
            const items = section.items.filter((item) => !(isViewer && item.href === ROUTES.chat));
            if (items.length === 0) return null;
            // A group with one row (Events, Chat) needs no heading; the row says it.
            const showHeading = items.length > 1 && section.group;
            const headingId = `sidebar-${section.id ?? section.group}`;
            return (
              <section
                key={section.id ?? section.group}
                aria-labelledby={showHeading ? headingId : undefined}
              >
                {showHeading && (
                  <h2 id={headingId} className="px-3.5 pb-1 text-xs font-semibold text-fg-subtle">
                    {section.group}
                  </h2>
                )}
                <ul className="space-y-0.5">
                  {items.map((item) => (
                    <SidebarRow
                      key={item.href}
                      item={item}
                      active={isPathActive(pathname, item.href)}
                      unread={item.href === ROUTES.chat ? unreadChats : 0}
                    />
                  ))}
                </ul>
              </section>
            );
          })}
          {isAdmin && (
            <ul>
              <li>
                <SidebarLink
                  item={{ icon: ShieldCheck, href: "/admin", label: "Admin" }}
                  active={isPathActive(pathname, "/admin")}
                  prefetch={false}
                />
              </li>
            </ul>
          )}
        </div>
      </nav>

      <div className="shrink-0 p-3">
        {profile ? (
          <Link
            href={profileHref(profile.username)}
            onClick={navPress}
            className="board-sheet flex min-h-11 items-center gap-3 rounded-md p-2 pr-3 transition-ui hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Avatar className="size-9 shrink-0">
              <AvatarImage src={avatar} alt="" />
              <AvatarFallback className="bg-surface-muted text-sm font-semibold text-fg">
                {initialOf(profile.displayName, "U")}
              </AvatarFallback>
            </Avatar>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold leading-tight text-fg">
                {profile.displayName}
              </span>
              <span className="block truncate text-xs text-fg-muted">@{profile.username}</span>
            </span>
          </Link>
        ) : (
          <Link
            href="/sign-in"
            className="flex h-11 w-full items-center justify-center rounded-md bg-brand text-sm font-semibold text-brand-fg transition-ui hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
          >
            Sign in
          </Link>
        )}
      </div>
    </aside>
  );
}

function SidebarRow({ item, active, unread }: { item: NavItem; active: boolean; unread: number }) {
  return (
    <li>
      <SidebarLink item={item} active={active} unread={unread} />
    </li>
  );
}

/** One sidebar link. The icon plays its animation on row hover or focus and on click. */
function SidebarLink({
  item,
  active,
  unread = 0,
  prefetch = true,
}: {
  item: NavItem;
  active: boolean;
  /** Unread count shown at the end of the row. */
  unread?: number;
  prefetch?: boolean;
}) {
  const icon = useIconHandle();
  return (
    <Link
      href={item.href}
      prefetch={prefetch}
      onClick={() => {
        navPress();
        icon.ref.current?.startAnimation();
      }}
      {...icon.handlers}
      aria-label={unread > 0 ? `${item.label}, ${unread} unread` : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(
        rowClass,
        active
          ? cn(HERE_STICKER, "sticker-caption -rotate-1 text-lg")
          : "font-medium text-fg-muted hover:bg-surface-muted hover:text-fg"
      )}
    >
      <NavIcon ref={icon.ref} href={item.href} icon={item.icon} size={20} active={active} />
      <span className="truncate">{item.label}</span>
      {unread > 0 && (
        <span
          aria-hidden="true"
          className="ml-auto flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-danger px-1.5 font-sans text-xs font-bold tabular-nums leading-none text-danger-fg"
        >
          {formatCount(unread)}
        </span>
      )}
    </Link>
  );
}
