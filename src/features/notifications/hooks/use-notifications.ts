"use client";

import { useEffect, useRef } from "react";
import useSWR, { mutate as globalMutate } from "swr";
import { fetcher } from "@/lib/browser/api";
import { hasActivePushSubscription, triggerBrowserNotification } from "./use-push-notifications";

const UNREAD_COUNT_KEY = "/api/notifications/unread-count";

/**
 * The nav/sidebar badge polls its own key, and every tab of the list has its
 * own cache entry; refresh them all whenever read state changes so the badge,
 * the other tabs and this one never disagree.
 */
function refreshUnreadBadge() {
  globalMutate((key) => typeof key === "string" && key.startsWith("/api/notifications"));
}

export type NotificationTab =
  | "all"
  | "messages"
  | "posts"
  | "mentions"
  | "replies"
  | "reactions"
  | "crushes"
  | "verified";

export interface NotificationItem {
  id: string;
  userId: string;
  type:
    | "LIKE"
    | "COMMENT"
    | "ARTICLE_COMMENT"
    | "REPLY"
    | "MENTION"
    | "REPOST"
    | "MATCH"
    | "CRUSH_ALERT"
    | "MILESTONE"
    | "STORY_LIKE"
    | "STORY_REPLY"
    | "FOLLOW"
    | "FRIEND"
    | "MESSAGE"
    | "NEW_POST"
    | "EVENT_REGISTRATION"
    | "EVENT_REMINDER"
    | "EVENT_UPDATE"
    | "COMMUNITY_JOIN_REQUEST"
    | "COMMUNITY_JOIN_APPROVED"
    | "GAMING_LOBBY_JOIN"
    | "GAMING_LOBBY_FULL"
    | "GAMING_MATCH_READY"
    | "TOURNAMENT_UPDATE"
    | "COURSE_ANSWER"
    | "REMINDER"
    | "NEWCOMER_HELP"
    | "INVITE_JOINED";
  actorId: string;
  referenceId: string | null;
  previewText: string | null;
  isRead: boolean;
  createdAt: string | Date;
  actor?: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl?: string | null;
    points?: number | null;
    institutionId?: string | null;
    role?: string | null;
    institution?: {
      name: string;
      slug?: string | null;
    } | null;
  } | null;
}

interface NotificationsResponse {
  notifications: NotificationItem[];
  unreadCount: number;
}

/**
 * The service worker posts `campusloop:push` to open tabs when a push lands;
 * refresh every notifications key right away instead of waiting for the poll.
 */
function useRefreshOnPush() {
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    function onMessage(event: MessageEvent) {
      if (event.data?.type !== "campusloop:push") return;
      globalMutate((key) => typeof key === "string" && key.startsWith("/api/notifications"));
    }
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);
}

export function useNotifications(tab: NotificationTab = "all") {
  const lastTopIdRef = useRef<string | null>(null);
  useRefreshOnPush();

  const { data, error, isLoading, mutate } = useSWR<NotificationsResponse>(
    `/api/notifications?tab=${tab}`,
    fetcher,
    {
      refreshInterval: 6000,
      revalidateOnFocus: true,
      revalidateIfStale: true,
      // The app-wide default would list the last tab's rows under the tab just opened.
      keepPreviousData: false,
      dedupingInterval: 3000,
    }
  );

  const notifications = data?.notifications || [];
  const unreadCount = data?.unreadCount || 0;

  useEffect(() => {
    // Still loading: leave the badges as they are.
    if (!data) return;
    // The list response carries the authoritative count; keep the nav badge in step.
    globalMutate(UNREAD_COUNT_KEY, { unreadCount }, false);

    if (typeof navigator !== "undefined" && "setAppBadge" in navigator) {
      if (unreadCount > 0) {
        navigator.setAppBadge(unreadCount).catch(() => {});
      } else if ("clearAppBadge" in navigator) {
        navigator.clearAppBadge().catch(() => {});
      }
    }

    if (data?.notifications && data.notifications.length > 0) {
      const top = data.notifications[0];
      if (lastTopIdRef.current && lastTopIdRef.current !== top.id && !top.isRead) {
        if (typeof document !== "undefined" && document.visibilityState === "hidden") {
          // When Web Push is live the service worker already shows this one;
          // only fall back to an in-page alert for browsers without it.
          hasActivePushSubscription().then((hasPush: boolean) => {
            if (hasPush) return;
            const actorName =
              top.type === "CRUSH_ALERT" ? "Someone" : top.actor?.displayName || "A classmate";
            triggerBrowserNotification(`CampusLoop: ${actorName}`, {
              body: top.previewText || "Sent you a new campus notification",
              url: "/notifications",
              tag: top.type,
            });
          });
        }
      }
      lastTopIdRef.current = top.id;
    }
  }, [data, unreadCount]);

  async function markAllAsRead() {
    // Optimistically mark all as read
    mutate((prev) => {
      if (!prev) return prev;
      return {
        notifications: prev.notifications.map((n) => ({ ...n, isRead: true })),
        unreadCount: 0,
      };
    }, false);

    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
    } catch (err) {
      console.warn("Failed to mark all as read:", err);
    } finally {
      mutate();
      refreshUnreadBadge();
    }
  }

  async function markAsRead(id: string) {
    mutate((prev) => {
      if (!prev) return prev;
      return {
        notifications: prev.notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
        unreadCount: Math.max(0, prev.unreadCount - 1),
      };
    }, false);

    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
    } catch (err) {
      console.warn("Failed to mark notification as read:", err);
      mutate();
    } finally {
      refreshUnreadBadge();
    }
  }

  /**
   * Permanently removes notifications. `scope: "all"` clears the current tab
   * (matching what the student can see); `scope: "read"` keeps unread ones.
   */
  async function clearAll(scope: "all" | "read" = "all") {
    const previous = data;

    mutate((prev) => {
      if (!prev) return prev;
      if (scope === "read") {
        const remaining = prev.notifications.filter((n) => !n.isRead);
        return { notifications: remaining, unreadCount: remaining.length };
      }
      return { notifications: [], unreadCount: 0 };
    }, false);

    try {
      const res = await fetch(`/api/notifications?scope=${scope}&tab=${encodeURIComponent(tab)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Request failed");
      await mutate();
      refreshUnreadBadge();
      return true;
    } catch (err) {
      console.warn("Failed to clear notifications:", err);
      // Put the list back rather than leaving the student staring at a false empty state.
      mutate(previous, false);
      return false;
    }
  }

  async function deleteOne(id: string) {
    const previous = data;

    mutate((prev) => {
      if (!prev) return prev;
      const target = prev.notifications.find((n) => n.id === id);
      return {
        notifications: prev.notifications.filter((n) => n.id !== id),
        unreadCount: target && !target.isRead ? Math.max(0, prev.unreadCount - 1) : prev.unreadCount,
      };
    }, false);

    try {
      const res = await fetch(`/api/notifications?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Request failed");
      refreshUnreadBadge();
      return true;
    } catch (err) {
      console.warn("Failed to delete notification:", err);
      mutate(previous, false);
      return false;
    }
  }

  return {
    notifications,
    unreadCount,
    /** True once this tab has a server response; until then the page shows its server-rendered list. */
    hasData: data !== undefined,
    isLoading,
    error,
    mutate,
    markAllAsRead,
    markAsRead,
    clearAll,
    deleteOne,
  };
}

export function useUnreadNotificationsCount() {
  useRefreshOnPush();
  const { data } = useSWR<{ unreadCount: number }>(UNREAD_COUNT_KEY, fetcher, {
    refreshInterval: 6000,
    dedupingInterval: 3000,
    revalidateOnFocus: true,
  });

  return data?.unreadCount || 0;
}
