"use client";

import { PlusIcon } from "@animateicons/react/lucide/plus-icon";
import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useIconHandle } from "@/components/ui/animated-icon";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { SeasonLogoEmblem } from "@/components/seasons/season-logo-emblem";
import { BrandLogo } from "@/components/ui/brand-logo";
import { DESKTOP_NAV_SECTIONS, type NavItem, ROUTES } from "@/constants/navigation";
import type { ShellProfile } from "@/lib/server-cache";
import { cn, getAvatarUrl, initialOf } from "@/lib/utils";
import { NavIcon } from "./nav-icons";
import { isPathActive, navPress, profileHref } from "./nav-utils";

interface AppSidebarProps {
  profile?: ShellProfile;
  isAdmin?: boolean;
  isViewer?: boolean;
}

const rowClass =
  "flex min-h-11 items-center gap-3 rounded-full px-4 text-[0.9375rem] font-medium transition-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Desktop-only persistent sidebar (>= 1024px): Home, Events, Learn, Chat, You, one Post button, your profile. */
export function AppSidebar({ profile, isAdmin, isViewer }: AppSidebarProps) {
  const pathname = usePathname() || ROUTES.home;
  const avatar = profile ? getAvatarUrl(profile.avatarUrl, profile.username) : "";
  const postIcon = useIconHandle();

  return (
    <aside
      aria-label="Sidebar"
      className="sticky top-0 hidden h-dvh w-[var(--nav-desktop-w)] shrink-0 flex-col border-r border-border bg-surface lg:flex"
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
            className="mb-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand text-[0.9375rem] font-semibold text-brand-fg transition-ui hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.98]"
          >
            <PlusIcon ref={postIcon.ref} size={20} className="[&_svg]:[stroke-width:2.5]" aria-hidden="true" />
            Post
          </Link>
        )}

        <div className="space-y-3">
          {DESKTOP_NAV_SECTIONS.map((section) => {
            const items = section.items.filter((item) => !(isViewer && item.href === ROUTES.chat));
            if (items.length === 0) return null;
            // A group with one row (Events, Chat) needs no heading; the row says it.
            const showHeading = items.length > 1 && section.group;
            const headingId = `sidebar-${section.id ?? section.group}`;
            return (
              <section key={section.id ?? section.group} aria-labelledby={showHeading ? headingId : undefined}>
                {showHeading && (
                  <h2 id={headingId} className="px-4 pb-1 text-xs font-semibold text-fg-subtle">
                    {section.group}
                  </h2>
                )}
                <ul className="space-y-0.5">
                  {items.map((item) => (
                    <SidebarRow key={item.href} item={item} active={isPathActive(pathname, item.href)} />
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

      <div className="shrink-0 border-t border-border p-3">
        {profile ? (
          <Link
            href={profileHref(profile.username)}
            onClick={navPress}
            className="flex min-h-11 items-center gap-3 rounded-full p-1.5 pr-3 transition-ui hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
            className="flex h-11 w-full items-center justify-center rounded-full bg-brand text-sm font-semibold text-brand-fg transition-ui hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            Sign in
          </Link>
        )}
      </div>
    </aside>
  );
}

function SidebarRow({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <li>
      <SidebarLink item={item} active={active} />
    </li>
  );
}

/** One sidebar link. The icon plays its animation on row hover or focus and on click. */
function SidebarLink({ item, active, prefetch = true }: { item: NavItem; active: boolean; prefetch?: boolean }) {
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
      aria-current={active ? "page" : undefined}
      className={cn(
        rowClass,
        active ? "bg-brand-subtle font-semibold text-brand-text" : "text-fg-muted hover:bg-surface-muted hover:text-fg"
      )}
    >
      <NavIcon ref={icon.ref} href={item.href} icon={item.icon} size={20} active={active} />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}
