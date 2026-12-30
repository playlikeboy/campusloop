"use client";

import { useEffect, useState } from "react";

/** Matches --dur-exit in globals.css. */
export const EXIT_MS = 150;

/**
 * Keeps an overlay mounted for its exit animation after `open` turns false.
 * Render with `data-state={state}` on elements using the `cl-overlay` /
 * `cl-panel` classes; unmount when `mounted` is false.
 */
export function usePresence(open: boolean, exitMs: number = EXIT_MS) {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  useEffect(() => {
    if (open || !mounted) return;
    let delay = exitMs;
    try {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) delay = 0;
    } catch {
      /* matchMedia unavailable */
    }
    const t = window.setTimeout(() => setMounted(false), delay);
    return () => window.clearTimeout(t);
  }, [open, mounted, exitMs]);

  return { mounted: open || mounted, state: (open ? "open" : "closed") as "open" | "closed" };
}
