"use client";

import { useEffect } from "react";

interface Actions {
  next: () => void;
  prev: () => void;
  toggleDone: () => void;
  toggleSidebar: () => void;
  toggleHelp: () => void;
}

/**
 * Course-level shortcuts (lecture navigation, done, sidebar, help). Playback keys
 * (Space, K, J, L, arrows, F, M, C) belong to the video player itself.
 * Ignored while typing.
 */
export function usePlayerKeys(actions: Actions) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable=true]") || e.metaKey || e.ctrlKey || e.altKey)
        return;
      if (e.key === "n") actions.next();
      else if (e.key === "p") actions.prev();
      else if (e.key === "d") actions.toggleDone();
      else if (e.key === "[") actions.toggleSidebar();
      else if (e.key === "?") actions.toggleHelp();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actions]);
}
