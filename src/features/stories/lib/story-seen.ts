"use client";

import { useSyncExternalStore } from "react";

/**
 * Which stories this browser has shown, one localStorage key per story. The
 * viewer marks them and the ring in the feed reads them.
 */
const seenKey = (storyId: string) => `cl_seen_story_${storyId}`;

const listeners = new Set<() => void>();
let version = 0;

function notify() {
  version += 1;
  for (const listener of listeners) listener();
}

export function isStorySeen(storyId: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(seenKey(storyId)) === "1";
  } catch {
    // Storage is blocked: every story stays new.
    return false;
  }
}

export function markStorySeen(storyId: string): void {
  if (typeof window === "undefined" || isStorySeen(storyId)) return;
  try {
    window.localStorage.setItem(seenKey(storyId), "1");
  } catch {
    // Storage is blocked or full: the ring stays bright, nothing else depends on it.
    return;
  }
  notify();
}

/** All of a person's stories have been shown, so their ring can dim. */
export function areAllSeen(stories: { id: string }[]): boolean {
  return stories.every((story) => isStorySeen(story.id));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab watched a story.
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", notify);
  };
}

/** Re-renders the component when a story is marked seen. */
export function useSeenStories(): void {
  useSyncExternalStore(
    subscribe,
    () => version,
    () => 0
  );
}
