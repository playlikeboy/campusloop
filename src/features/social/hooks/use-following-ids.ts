"use client";

import { useCallback, useMemo } from "react";
import useSWR, { useSWRConfig } from "swr";
import { fetcher } from "@/lib/browser/api";

export const FOLLOWING_IDS_KEY = "/api/follows/ids";

type FollowingIds = { ids: string[] };

/**
 * The signed-in viewer's followed profile ids, fetched once and shared by every
 * post card, so "Follow" / "Following" starts right and stays in sync across
 * cards after a follow or unfollow. Pass `enabled: false` when signed out.
 */
export function useFollowingIds(enabled: boolean) {
  const { data } = useSWR<FollowingIds>(enabled ? FOLLOWING_IDS_KEY : null, fetcher, {
    dedupingInterval: 60_000,
    revalidateOnFocus: false,
  });
  const { mutate } = useSWRConfig();
  const set = useMemo(() => new Set(data?.ids ?? []), [data]);

  /** Optimistically mark `profileId` followed or not in the shared list. */
  const setFollowing = useCallback(
    (profileId: string, following: boolean) =>
      mutate<FollowingIds>(
        FOLLOWING_IDS_KEY,
        (current) => {
          const ids = (current?.ids ?? []).filter((id) => id !== profileId);
          return { ids: following ? [profileId, ...ids] : ids };
        },
        { revalidate: false }
      ),
    [mutate]
  );

  return { isFollowing: (profileId?: string | null) => Boolean(profileId && set.has(profileId)), setFollowing };
}
