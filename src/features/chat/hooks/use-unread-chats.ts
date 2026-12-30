"use client";

import useSWR from "swr";
import { fetcher } from "@/lib/browser/api";

interface InboxRow {
  unreadCount?: number;
  isMuted?: boolean;
}

/**
 * Conversations with unread messages, muted ones left out. The phone tab bar and
 * the desktop sidebar both use it. The key is the inbox's own (messenger-view),
 * so all of them share one request.
 */
export function useUnreadChats(enabled: boolean): number {
  const { data } = useSWR<InboxRow[]>(enabled ? "/api/chat" : null, fetcher, {
    refreshInterval: 60_000,
    dedupingInterval: 20_000,
    revalidateOnFocus: true,
  });
  return countUnreadChats(data);
}

export function countUnreadChats(rows: InboxRow[] | undefined): number {
  if (!Array.isArray(rows)) return 0;
  return rows.filter((c) => (c.unreadCount ?? 0) > 0 && !c.isMuted).length;
}
