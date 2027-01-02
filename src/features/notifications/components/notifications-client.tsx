"use client";

import { Bell, CheckCheck, Eraser, MoreHorizontal, RotateCw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PushNotificationToggle } from "./push-notification-toggle";
import { BOARD_COLUMN } from "@/features/shell/components/board-page";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { CaptionTabMark, captionTabClass } from "@/ui/caption-tab";
import { ConfirmDialog } from "@/ui/confirm-dialog";
import { EmptyState } from "@/ui/empty-state";
import { Skeleton } from "@/ui/skeleton";
import { useHydrated } from "@/ui/hooks/use-hydrated";
import { type NotificationItem, type NotificationTab, useNotifications, useUnreadNotificationsCount } from "@/features/notifications/hooks/use-notifications";
import { trackNotificationOpen } from "@/lib/browser/ga4";
import { haptics } from "@/lib/browser/haptics";
import { sounds } from "@/lib/browser/sounds";
import { groupByDay, INDIA_OFFSET_MINUTES } from "@/features/notifications/lib/notification-meta";
import { NotificationRow } from "./notification-row";
import { cn } from "@/lib/utils";

interface NotificationsClientProps {
  initialNotifications: NotificationItem[];
  initialUnreadCount: number;
}

const TABS: { id: NotificationTab; label: string; empty: string }[] = [
  { id: "all", label: "All", empty: "You're all caught up" },
  { id: "messages", label: "Messages", empty: "No new messages" },
  { id: "posts", label: "Following", empty: "The people you follow are quiet" },
  { id: "mentions", label: "Mentions", empty: "Nobody's @'d you yet" },
  { id: "replies", label: "Replies", empty: "No replies yet" },
  { id: "reactions", label: "Likes", empty: "No likes yet" },
  { id: "crushes", label: "Match", empty: "No matches or crushes yet" },
];

export function NotificationsClient({ initialNotifications, initialUnreadCount }: NotificationsClientProps) {
  const [activeTab, setActiveTab] = useState<NotificationTab>("all");
  const [menuOpen, setMenuOpen] = useState(false);
  const [pendingClear, setPendingClear] = useState<"all" | "read" | null>(null);
  const [isClearing, setIsClearing] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function close(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    }
    function esc(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [menuOpen]);

  const { notifications, unreadCount, hasData, isLoading, error, mutate, markAllAsRead, markAsRead, clearAll } =
    useNotifications(activeTab);
  // The server-rendered list only stands in until the first response. Falling
  // back to it whenever the live list is empty brought deleted rows back.
  const list = hasData ? notifications : activeTab === "all" ? initialNotifications : [];
  const badgeCount = useUnreadNotificationsCount();
  const unread = hasData ? unreadCount : activeTab === "all" ? initialUnreadCount : badgeCount;
  // The server groups by India time; the browser switches to its own day after hydration.
  const hydrated = useHydrated();
  const groups = groupByDay(list, undefined, hydrated ? undefined : INDIA_OFFSET_MINUTES);
  const tab = TABS.find((t) => t.id === activeTab) ?? TABS[0];

  function open(n: NotificationItem) {
    haptics.light();
    trackNotificationOpen(n.type.toLowerCase());
    if (!n.isRead) markAsRead(n.id);
  }

  async function clear(scope: "all" | "read") {
    setIsClearing(true);
    const ok = await clearAll(scope);
    setIsClearing(false);
    setPendingClear(null);
    setMenuOpen(false);
    if (ok) {
      sounds.archive();
      toast.success(scope === "all" ? "Notifications deleted" : "Read notifications cleared");
    } else {
      toast.error("Couldn't clear notifications. Try again.");
    }
  }

  return (
    <div className={cn(BOARD_COLUMN, "max-w-2xl pb-28")}>
      <header className="sticky top-(--app-bar-h) z-20 bg-bg">
        <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-2 sm:px-1">
          <div className="flex items-center gap-2">
            <h1 className="text-3xl text-fg">Notifications</h1>
            {unread > 0 && <Badge variant="brand">{unread} new</Badge>}
          </div>
          <div className="flex items-center gap-1">
            {unread > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  haptics.success();
                  markAllAsRead();
                }}
              >
                <CheckCheck aria-hidden="true" />
                <span className="hidden sm:inline">Mark all read</span>
                <span className="sr-only sm:hidden">Mark all as read</span>
              </Button>
            )}
            {list.length > 0 && (
              <div className="relative" ref={menuRef}>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  aria-label="More actions"
                >
                  <MoreHorizontal aria-hidden="true" />
                </Button>
                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute top-12 right-0 z-30 w-60 overflow-hidden rounded-md border border-border bg-surface-raised py-1 shadow-lg"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => setPendingClear("read")}
                      className="flex min-h-11 w-full cursor-pointer items-center gap-2.5 px-4 text-left text-sm text-fg hover:bg-surface-muted"
                    >
                      <Eraser aria-hidden="true" className="size-4" />
                      Clear read ones
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => setPendingClear("all")}
                      className="flex min-h-11 w-full cursor-pointer items-center gap-2.5 px-4 text-left text-sm text-danger hover:bg-danger-subtle"
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                      {activeTab === "all" ? "Delete all" : "Delete all in this tab"}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        <fieldset className="no-scrollbar flex min-w-0 gap-5 overflow-x-auto px-4 pb-1 sm:px-1">
          <legend className="sr-only">Filter notifications</legend>
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={activeTab === t.id}
              onClick={() => setActiveTab(t.id)}
              className={captionTabClass(activeTab === t.id)}
            >
              {t.label}
              {activeTab === t.id && <CaptionTabMark />}
            </button>
          ))}
        </fieldset>
      </header>

      <PushNotificationToggle variant="banner" />

      {list.length > 0 ? (
        <div>
          {groups.map((group) => (
            <section key={group.id} aria-labelledby={`notif-group-${group.id}`}>
              <h2 id={`notif-group-${group.id}`} className="px-4 pt-3 pb-1.5 text-lg text-fg sm:px-1">
                {group.label}
              </h2>
              <ul className="board-sheet divide-y divide-border overflow-hidden">
                {group.items.map((n) => (
                  <NotificationRow key={n.id} n={n} onOpen={open} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : isLoading ? (
        <ul aria-busy="true" aria-label="Loading notifications" className="board-sheet divide-y divide-border overflow-hidden">
          {[0, 1, 2, 3, 4].map((i) => (
            <li key={i} className="flex items-start gap-3 px-4 py-3">
              <Skeleton className="size-11 shrink-0 rounded-full" />
              <div className="flex-1 space-y-2 pt-1">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/4" />
              </div>
            </li>
          ))}
        </ul>
      ) : error ? (
        <EmptyState
          bordered
          icon={RotateCw}
          title="Couldn't load notifications"
          description="Check your internet and try again."
          action={
            <Button variant="outline" onClick={() => void mutate()}>
              Try again
            </Button>
          }
        />
      ) : (
        <EmptyState
          bordered
          icon={Bell}
          title={tab.empty}
          description="Nothing new. Likes, replies and follows land here."
          action={
            <Button asChild variant="outline">
              <Link href="/feeds">Go to your feed</Link>
            </Button>
          }
        />
      )}

      <ConfirmDialog
        isOpen={pendingClear !== null}
        variant="danger"
        isLoading={isClearing}
        title={pendingClear === "read" ? "Clear read notifications?" : "Delete all notifications?"}
        description={
          pendingClear === "read"
            ? "Read notifications are removed. Unread ones stay."
            : activeTab === "all"
              ? "Every notification is removed. You can't undo this."
              : "Every notification in this tab is removed. You can't undo this."
        }
        confirmText={pendingClear === "read" ? "Clear" : "Delete all"}
        onConfirm={() => clear(pendingClear ?? "all")}
        onClose={() => {
          if (!isClearing) setPendingClear(null);
        }}
      />
    </div>
  );
}
