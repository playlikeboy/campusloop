"use client";

import { useEffect, useState } from "react";

const TICK_MS = 15_000;

/**
 * The time, for labels such as "tomorrow at 9:05 pm" and for the moment an episode opens.
 * The first render uses the time of the server, so the HTML and the browser agree.
 */
export function useClock(renderedAt: number): number {
  const [now, setNow] = useState(renderedAt);
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = window.setInterval(update, TICK_MS);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return now;
}
