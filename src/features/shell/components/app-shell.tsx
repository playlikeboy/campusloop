"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { MobileDrawer } from "./mobile-drawer";
import { PreviewModeBanner } from "@/features/trust/components/preview-mode-banner";
import { SeasonDecoration } from "@/features/seasons/components/season-decoration";
import { TrustProvider } from "@/features/trust/components/trust-provider";
import { ROUTES } from "@/config/navigation";
import { useClientShellProfile } from "@/features/session/hooks/use-client-shell-profile";
import type { ShellProfile } from "@/server/platform/server-cache";
import type { ClientTrust } from "@/lib/account/trust";
import { useIdle } from "@/ui/hooks/use-idle";
import { useUnreadNotificationsCount } from "@/features/notifications/hooks/use-notifications";
import { cn } from "@/lib/utils";
import { AppBottomNav } from "./app-bottom-nav";
import { AppSidebar } from "./app-sidebar";
import { AppTopBar } from "./app-top-bar";
import { navPress } from "@/features/shell/lib/nav-utils";

// Closed until someone searches, so its code waits until the page is usable.
const GlobalSearchModal = dynamic(
  () => import("@/features/search/components/global-search-modal").then((m) => m.GlobalSearchModal),
  { ssr: false }
);

type AnonMode = "ALL" | "NON_ANONYMOUS";

export interface AppChromeProps {
  profile?: ShellProfile;
  collegeName?: string;
  isAdmin?: boolean;
  /** Still in the legacy Campus Preview hub: the banner asks them to pick a college. */
  isViewer?: boolean;
  /** Trust tier and unlocked capabilities, from getClientTrust (src/server/auth/trust-server.ts). */
  trust?: ClientTrust;
  /**
   * "full": top bar at every width (AppShell default).
   * "none": full-screen flows (chat, post deck) that own their header.
   */
  topBar?: "full" | "none";
  /** Rendered inside the content column, after the top bar. */
  children?: React.ReactNode;
}

export interface AppShellProps extends Omit<AppChromeProps, "topBar" | "children"> {
  children: React.ReactNode;
  /** Optional right rail shown at >= 1280px beside the content column. */
  contextRail?: React.ReactNode;
  /** Full-screen flows (chat, post deck) that own their header: no top bar, no content padding. */
  fullBleed?: boolean;
}

/**
 * Chrome: desktop sidebar, top bar, mobile drawer, bottom tab bar and the search palette.
 * Renders as `sidebar + [column: top bar + children]` inside the parent's flex row.
 */
export function AppChrome({ topBar = "full", children, trust, ...server }: AppChromeProps) {
  // Static signed-out snapshots (/courses) render with no profile; fill it in the browser.
  // Members get the normal app: navigation is never trimmed. Locked actions
  // open the "Verify to unlock" sheet instead (see TrustProvider).
  const { profile, collegeName, isAdmin } = useClientShellProfile(server);
  const pathname = usePathname() || ROUTES.home;
  const unreadCount = useUnreadNotificationsCount();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const idle = useIdle();
  const [anonMode, setAnonMode] = useState<AnonMode>("ALL");
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const openSearch = useCallback(() => setSearchOpen(true), []);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        navPress();
        setSearchOpen(true);
      }
    };
    const onOpenPalette = () => setSearchOpen(true);
    // Other surfaces dispatch these events instead of importing the shell.
    const onOpenDrawer = () => {
      if (window.matchMedia("(max-width: 1023px)").matches) setDrawerOpen(true);
    };
    const onCloseDrawer = () => setDrawerOpen(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("campusloop_open_search_palette", onOpenPalette);
    window.addEventListener("campusloop_open_mobile_drawer", onOpenDrawer);
    window.addEventListener("campusloop_close_mobile_drawer", onCloseDrawer);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("campusloop_open_search_palette", onOpenPalette);
      window.removeEventListener("campusloop_open_mobile_drawer", onOpenDrawer);
      window.removeEventListener("campusloop_close_mobile_drawer", onCloseDrawer);
    };
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("campusloop_feed_visibility");
      if (saved === "NON_ANONYMOUS" || saved === "ALL") {
        setAnonMode(saved);
        return;
      }
    } catch {}
    if (profile?.feedVisibility === "NON_ANONYMOUS" || profile?.feedVisibility === "ALL") {
      setAnonMode(profile.feedVisibility);
    }
  }, [profile?.feedVisibility]);

  const changeAnonMode = useCallback((mode: AnonMode) => {
    setAnonMode(mode);
    try {
      localStorage.setItem("campusloop_feed_visibility", mode);
    } catch {}
    window.dispatchEvent(new CustomEvent("campusloop_feed_visibility_change", { detail: mode }));
    fetch("/api/profile/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ feedVisibility: mode }),
    }).catch(() => {});
    navPress();
  }, []);

  const topBarNode =
    topBar === "none" ? null : (
      // The wrapper is what sticks: a sticky child cannot leave a parent of its own height.
      // Phones: the composer is a focused screen with its own header, so the app bar steps aside.
      <div
        className={cn(
          "sticky top-0 z-[var(--z-sticky-nav)]",
          pathname === ROUTES.newPost && "max-lg:hidden"
        )}
      >
        <AppTopBar
          profile={profile}
          collegeName={collegeName}
          isAdmin={isAdmin}
          canPost={Boolean(profile)}
          onOpenDrawer={() => setDrawerOpen(true)}
          onOpenSearch={openSearch}
        />
      </div>
    );

  return (
    <TrustProvider trust={trust}>
      <AppSidebar profile={profile} isAdmin={isAdmin} />
      {children === undefined ? (
        topBarNode
      ) : (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {topBarNode}
          {children}
        </div>
      )}
      <MobileDrawer
        open={drawerOpen}
        onClose={closeDrawer}
        pathname={pathname}
        profile={profile}
        collegeName={collegeName}
        isAdmin={isAdmin}
        unreadCount={unreadCount}
        anonMode={anonMode}
        onAnonModeChange={changeAnonMode}
        onOpenSearch={openSearch}
      />
      <AppBottomNav restricted={!profile} />
      {(idle || searchOpen) && (
        <GlobalSearchModal isOpen={searchOpen} onClose={() => setSearchOpen(false)} />
      )}
      <SeasonDecoration />
    </TrustProvider>
  );
}

export function AppShell({
  children,
  profile,
  collegeName,
  isAdmin,
  isViewer,
  trust,
  contextRail,
  fullBleed,
}: AppShellProps) {
  return (
    <div className={cn("app-surface isolate flex bg-bg text-fg", fullBleed ? "h-dvh overflow-hidden" : "min-h-dvh overflow-x-clip")}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[var(--z-toast)] focus:rounded-md focus:bg-brand focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-brand-fg"
      >
        Skip to main content
      </a>
      <AppChrome
        profile={profile}
        collegeName={collegeName}
        isAdmin={isAdmin}
        isViewer={isViewer}
        trust={trust}
        topBar={fullBleed ? "none" : "full"}
      >
        {fullBleed ? (
          <main id="main" className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {children}
          </main>
        ) : (
          <div className="mx-auto flex w-full max-w-[var(--container)] flex-1 gap-8 px-[var(--gutter)] pb-[calc(var(--nav-mobile-h)+env(safe-area-inset-bottom)+1rem)] lg:pb-8">
            <main id="main" className="min-w-0 flex-1">
              {profile && trust?.tier === "member" && (
                <PreviewModeBanner pickCollege={trust.inViewerHub || Boolean(isViewer)} />
              )}
              {children}
            </main>
            {contextRail && (
              <aside aria-label="Related" className="hidden w-80 shrink-0 xl:block">
                {contextRail}
              </aside>
            )}
          </div>
        )}
      </AppChrome>
    </div>
  );
}
