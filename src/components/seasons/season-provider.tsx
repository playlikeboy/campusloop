"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { SeasonDefinition } from "@/constants/seasons";
import { getSeasonById } from "@/lib/seasons";

const SeasonContext = createContext<{ id: string | null; now: number }>({ id: null, now: 0 });

/**
 * Gives client components the active season. It starts from the server's
 * choice, so the first render matches the HTML, then follows `data-season` on
 * <html>, which the boot script in the root layout may have corrected (a cached
 * page that crossed a season date, or an admin preview).
 */
export function SeasonProvider({
  seasonId,
  now: serverNow,
  children,
}: {
  seasonId: string | null;
  /** Server render time, so "days left" is the same text in the HTML and on hydration. */
  now: number;
  children: React.ReactNode;
}) {
  const [id, setId] = useState<string | null>(seasonId);
  const [now, setNow] = useState(serverNow);

  useEffect(() => {
    const root = document.documentElement;
    const read = () => setId(root.getAttribute("data-season") || null);
    read();
    // A cached page may be hours old: switch to the browser's clock once mounted.
    setNow(Date.now());
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ["data-season"] });
    return () => observer.disconnect();
  }, []);

  const value = useMemo(() => ({ id, now }), [id, now]);
  return <SeasonContext.Provider value={value}>{children}</SeasonContext.Provider>;
}

/** The active season, or null between seasons or when the admin turned seasons off. */
export function useSeason(): SeasonDefinition | null {
  return getSeasonById(useContext(SeasonContext).id);
}

/** "Now" for season labels: the server's render time first, then the browser's clock. */
export function useSeasonNow(): number {
  return useContext(SeasonContext).now;
}
