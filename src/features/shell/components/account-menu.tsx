"use client";

import { Bell, Bookmark, Flame, Gem, Settings, ShieldCheck, User, UserPlus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/ui/avatar";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { ThemeToggle } from "./theme-toggle";
import { ROUTES } from "@/config/navigation";
import { activePlan, PLAN_LABEL } from "@/lib/plans/catalog";
import type { ShellProfile } from "@/server/platform/server-cache";
import { cn, getAvatarUrl, initialOf } from "@/lib/utils";
import { isPathActive, navPress, profileHref } from "@/features/shell/lib/nav-utils";

const itemClass =
  "flex min-h-11 items-center gap-2.5 rounded-md px-3 text-sm font-medium text-fg transition-ui hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Avatar button in the top bar (phone and desktop) with the account popover:
 * your profile and the pages the old You tab covered. Escape and outside
 * click close it.
 */
export function AccountMenu({
  profile,
  campus,
  isAdmin,
}: {
  profile: ShellProfile;
  campus?: string | null;
  isAdmin?: boolean;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const avatar = getAvatarUrl(profile.avatarUrl, profile.username);
  const plan = activePlan(profile);
  // Rings the avatar on the pages the old You tab owned, so you still see where you are.
  const onYourPages = [
    profileHref(profile.username),
    ROUTES.profile,
    ROUTES.saved,
    ROUTES.streaks,
    ROUTES.invites,
    ROUTES.settings,
  ].some((href) => isPathActive(pathname || "", href));

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => {
          navPress();
          setOpen((v) => !v);
        }}
        className="flex size-11 items-center justify-center rounded-full transition-ui hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label="Your account"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Avatar
          className={cn(
            "size-8 ring-offset-2 ring-offset-surface transition-shadow",
            onYourPages ? "ring-2 ring-brand" : "ring-1 ring-border"
          )}
        >
          <AvatarImage src={avatar} alt="" />
          <AvatarFallback className="bg-surface-muted text-xs font-semibold text-fg">
            {initialOf(profile.displayName, "U")}
          </AvatarFallback>
        </Avatar>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Account"
          // Also covers a link to the page already open, where the path never changes.
          onClick={(e) => (e.target as HTMLElement).closest("a") && setOpen(false)}
          className="sticker-pop absolute right-0 top-12 z-[var(--z-dropdown)] max-h-[calc(100dvh-5rem)] w-64 overflow-y-auto overscroll-contain origin-top-right rounded-lg bg-surface-raised p-1.5 shadow-lg [--pop-from:2deg]"
        >
          <div className="px-3 py-2">
            <p className="truncate text-sm font-semibold text-fg">{profile.displayName}</p>
            <p className="truncate text-xs text-fg-muted">@{profile.username}</p>
            {campus && <p className="mt-1 truncate text-xs text-fg-subtle">{campus}</p>}
            <p className="mt-1 text-xs text-fg-muted">
              <span className="font-semibold tabular-nums text-fg">{(profile.points ?? 0).toLocaleString("en-IN")}</span>{" "}
              Loop Points
            </p>
          </div>
          <div className="my-1 border-t border-border" />
          <Link href={profileHref(profile.username)} role="menuitem" className={itemClass}>
            <User className="size-4 text-fg-muted" aria-hidden="true" />
            Your profile
          </Link>
          <Link href={ROUTES.notifications} role="menuitem" className={itemClass}>
            <Bell className="size-4 text-fg-muted" aria-hidden="true" />
            Notifications
          </Link>
          <Link href={ROUTES.saved} role="menuitem" className={itemClass}>
            <Bookmark className="size-4 text-fg-muted" aria-hidden="true" />
            Saved
          </Link>
          <Link href={ROUTES.streaks} role="menuitem" className={itemClass}>
            <Flame className="size-4 text-fg-muted" aria-hidden="true" />
            Streaks
          </Link>
          <Link href={ROUTES.invites} role="menuitem" className={itemClass}>
            <UserPlus className="size-4 text-fg-muted" aria-hidden="true" />
            Invite friends
          </Link>
          {plan === "FREE" ? (
            <Link href="/pricing" role="menuitem" className={itemClass}>
              <Gem className="size-4 text-brand-text" aria-hidden="true" />
              Get Plus
            </Link>
          ) : (
            <Link href="/settings/plan" role="menuitem" className={itemClass}>
              <Gem className="size-4 text-brand-text" aria-hidden="true" />
              Your plan
              <span className="ml-auto text-xs font-semibold text-brand-text">{PLAN_LABEL[plan]}</span>
            </Link>
          )}
          <Link href={ROUTES.settings} role="menuitem" className={itemClass}>
            <Settings className="size-4 text-fg-muted" aria-hidden="true" />
            Settings
          </Link>
          {isAdmin && (
            <Link href="/admin" role="menuitem" className={itemClass}>
              <ShieldCheck className="size-4 text-fg-muted" aria-hidden="true" />
              Admin
            </Link>
          )}
          <div className="flex min-h-11 items-center justify-between px-3">
            <span className="text-sm font-medium text-fg">Dark mode</span>
            <ThemeToggle />
          </div>
          <div className="my-1 border-t border-border" />
          <SignOutButton variant="menu-item" />
        </div>
      )}
    </div>
  );
}
