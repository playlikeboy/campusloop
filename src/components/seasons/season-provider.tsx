"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { SEASON_STORAGE, type SeasonDefinition } from "@/constants/seasons";
import { getActiveSeason, getSeasonById, parseSeasonSetting } from "@/lib/seasons";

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

  // The admin setting (auto, off or a forced season) comes from /api/season at most every
  // 10 minutes. It is stored for the boot script, so the next page load is right before paint.
  useEffect(() => {
    const REFRESH_MS = 10 * 60 * 1000;
    let cancelled = false;
    try {
      const last = Number(localStorage.getItem(SEASON_STORAGE.adminFetchedAt) || 0);
      if (Date.now() - last < REFRESH_MS) return;
    } catch {
      return; // No storage: stay on the season picked by date.
    }
    fetch("/api/season")
      .then((res) => (res.ok ? (res.json() as Promise<{ setting?: string }>) : null))
      .then((data) => {
        if (cancelled || !data) return;
        const setting = parseSeasonSetting(data.setting ?? null);
        try {
          localStorage.setItem(SEASON_STORAGE.admin, setting);
          localStorage.setItem(SEASON_STORAGE.adminFetchedAt, String(Date.now()));
          // An admin preview in this browser wins over the site setting.
          if (localStorage.getItem(SEASON_STORAGE.preview)) return;
        } catch {
          // Ignore: apply for this page only.
        }
        const next = getActiveSeason(Date.now(), setting)?.id ?? null;
        const root = document.documentElement;
        if (next) root.setAttribute("data-season", next);
        else root.removeAttribute("data-season");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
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
