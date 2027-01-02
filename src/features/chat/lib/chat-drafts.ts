"use client";

import { useSyncExternalStore } from "react";

/**
 * Unsent message text per chat, kept in memory while the tab is open. Switching chats, leaving
 * the messenger or a failed send never throws away what someone typed. Keys carry the user id,
 * because both people in a chat share its conversation id.
 */
const drafts = new Map<string, string>();
const listeners = new Set<() => void>();

export function getDraft(key: string): string {
  return drafts.get(key) ?? "";
}

export function setDraft(key: string, text: string): void {
  if (text) drafts.set(key, text);
  else drafts.delete(key);
  for (const notify of listeners) notify();
}

/** Puts back text that failed to send, after anything typed since. */
export function restoreDraft(key: string, text: string): void {
  const typed = getDraft(key);
  setDraft(key, typed.trim() ? `${typed}\n${text}` : text);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useChatDraft(key: string) {
  const value = useSyncExternalStore(
    subscribe,
    () => getDraft(key),
    () => ""
  );
  return [value, (text: string) => setDraft(key, text)] as const;
}
