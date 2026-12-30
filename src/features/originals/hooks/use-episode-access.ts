"use client";

import { useSyncExternalStore } from "react";
import useSWR from "swr";
import { hasAuthCookie } from "@/features/auth/lib/auth-cookie";
import { fetcher } from "@/lib/browser/api";
import { type Access, decideAccess, EARLY_MS, type Timed } from "@/lib/originals/schedule";
import { accessPath } from "@/lib/originals/view";

const never = () => () => undefined;

export interface EpisodeAccessState {
  access: Access;
  /** A signed-in browser is still waiting for the answer of the server. */
  checking: boolean;
}

/**
 * What this visitor may do with an episode. Guests mostly need no request, because the page
 * knows their answer. The server is asked for a signed-in browser in the early day, and for
 * everybody when a page from the cache says that the video is missing.
 */
export function useEpisodeAccess(show: string, episode: (Timed & { number: number }) | null, now: number): EpisodeAccessState {
  const signedIn = useSyncExternalStore(never, hasAuthCookie, () => false);
  const asGuest = episode ? decideAccess({ ...episode, isMember: false, now }) : "wait";
  const inEarlyDay = episode !== null && asGuest !== "open" && now >= Date.parse(episode.at) - EARLY_MS;
  const ask = inEarlyDay && (signedIn || asGuest === "late");
  const { data, error, isLoading } = useSWR<{ access: Access }>(ask ? accessPath(show, episode.number) : null, fetcher, {
    revalidateOnFocus: false,
  });
  return { access: ask && data ? data.access : asGuest, checking: ask && isLoading && !error };
}
