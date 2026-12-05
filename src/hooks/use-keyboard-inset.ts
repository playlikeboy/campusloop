"use client";

import { useEffect, useState } from "react";

/**
 * Height of the on-screen keyboard (or any other overlay that shrinks the
 * visual viewport), in CSS pixels. iOS Safari does not resize the layout
 * viewport when the keyboard opens, so a sticky footer would sit behind it;
 * offsetting by this value keeps it above the keys. Android Chrome resizes the
 * layout viewport itself, so this stays at 0 there.
 */
export function useKeyboardInset(enabled = true) {
  const [inset, setInset] = useState(0);

  useEffect(() => {
    if (!enabled || typeof window === "undefined" || !window.visualViewport) return;
    const vv = window.visualViewport;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const next = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
        // Ignore tiny differences from browser chrome collapsing.
        setInset(next > 80 ? next : 0);
      });
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      cancelAnimationFrame(frame);
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, [enabled]);

  return inset;
}
