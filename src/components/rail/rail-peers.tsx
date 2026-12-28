"use client";

import { RotateCw, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import type { Institution, UserProfile } from "@/db/schema";
import { trackFollow } from "@/lib/analytics/ga4";
import { fetcher } from "@/lib/api";
import { cn, initialOf } from "@/lib/utils";
import { RAIL_FOCUS, RAIL_MORE, RailSection } from "./rail-section";

const MAX_PEERS = 4;
/** Loop Points at which the shield shows next to a name. */
const SHIELD_POINTS = 150;
/** Wait for the follow to land before asking for new suggestions. */
const REFRESH_DELAY_MS = 500;

type SuggestedPeer = UserProfile & { institution?: Institution | null };

/** Students to follow, without the ones the reader follows already. */
export function RailPeers() {
  const [followedIds, setFollowedIds] = useState<Record<string, boolean>>({});
  const [isRefreshing, setIsRefreshing] = useState(false);
  const { data, mutate } = useSWR<SuggestedPeer[]>("/api/profile/suggested", fetcher, {
    revalidateIfStale: true,
    dedupingInterval: 10000,
  });
  const peers = (data ?? []).slice(0, MAX_PEERS);

  async function handleRefresh() {
    setIsRefreshing(true);
    try {
      await mutate();
    } finally {
      setIsRefreshing(false);
    }
  }

  async function handleFollowToggle(peer: SuggestedPeer) {
    const wasFollowed = Boolean(followedIds[peer.id]);
    setFollowedIds((prev) => ({ ...prev, [peer.id]: !wasFollowed }));
    try {
      const res = await fetch(`/api/profile/${peer.username}/follow`, { method: wasFollowed ? "DELETE" : "POST" });
      if (!res.ok) throw new Error(`Follow request failed with ${res.status}`);
      if (wasFollowed) {
        toast.info(`Unfollowed @${peer.username}`);
      } else {
        toast.success(`Following @${peer.username}`);
        trackFollow(peer.username);
        mutate((current) => current?.filter((p) => p.id !== peer.id), false);
      }
      setTimeout(() => mutate(), REFRESH_DELAY_MS);
    } catch {
      setFollowedIds((prev) => ({ ...prev, [peer.id]: wasFollowed }));
      toast.error("Failed to update follow status");
    }
  }

  if (peers.length === 0) return null;

  return (
    <RailSection
      title="Who to follow"
      action={
        <button
          type="button"
          onClick={handleRefresh}
          disabled={isRefreshing}
          title="Show other people"
          aria-label="Show other people"
          className={cn(
            "flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-fg-muted transition-ui hover:bg-surface-muted hover:text-fg",
            RAIL_FOCUS
          )}
        >
          <RotateCw className={cn("size-4", isRefreshing && "animate-spin")} aria-hidden="true" />
        </button>
      }
    >
      <ul>
        {peers.map((peer) => {
          const isFollowed = Boolean(followedIds[peer.id]);
          return (
            <li key={peer.id} className="flex items-center gap-2 pr-4 transition-ui hover:bg-surface-muted">
              <Link
                href={`/@${peer.username}`}
                className={cn("flex min-w-0 flex-1 items-center gap-3 py-2 pl-4", RAIL_FOCUS)}
              >
                <Avatar className="size-10 shrink-0">
                  <AvatarImage src={peer.avatarUrl || ""} alt="" />
                  <AvatarFallback className="bg-surface-muted text-sm font-bold text-fg">
                    {initialOf(peer.displayName)}
                  </AvatarFallback>
                </Avatar>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="flex items-center gap-1">
                    <span className="truncate text-sm font-bold text-fg">{peer.displayName}</span>
                    {peer.points >= SHIELD_POINTS && (
                      <ShieldCheck className="size-4 shrink-0 text-brand-text" aria-hidden="true" />
                    )}
                  </span>
                  <span className="block truncate text-sm text-fg-subtle">@{peer.username}</span>
                </span>
              </Link>
              <Button
                type="button"
                size="sm"
                variant={isFollowed ? "outline" : "secondary"}
                onClick={() => handleFollowToggle(peer)}
                aria-label={`${isFollowed ? "Unfollow" : "Follow"} @${peer.username}`}
                className="shrink-0"
              >
                {isFollowed ? "Following" : "Follow"}
              </Button>
            </li>
          );
        })}
      </ul>
      <Link href="/explore" className={RAIL_MORE}>
        Show more
      </Link>
    </RailSection>
  );
}
