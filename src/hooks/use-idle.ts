"use client";

import { useEffect, useState } from "react";

const IDLE_DEADLINE_MS = 4000;
/** Safari has no requestIdleCallback. */
const FALLBACK_DELAY_MS = 1500;

/**
 * False while the page is loading, then true once the browser has nothing better
 * to do. For parts nobody can see yet, such as closed dialogs: mount them (and
 * load their code) after the page is usable.
 */
export function useIdle(): boolean {
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    let cancel = () => {};
    const schedule = () => {
      if (typeof window.requestIdleCallback === "function") {
        const id = window.requestIdleCallback(() => setIdle(true), { timeout: IDLE_DEADLINE_MS });
        cancel = () => window.cancelIdleCallback(id);
        return;
      }
      const id = window.setTimeout(() => setIdle(true), FALLBACK_DELAY_MS);
      cancel = () => window.clearTimeout(id);
    };

    if (document.readyState === "complete") {
      schedule();
    } else {
      window.addEventListener("load", schedule, { once: true });
      cancel = () => window.removeEventListener("load", schedule);
    }
    return () => cancel();
  }, []);

  return idle;
}
