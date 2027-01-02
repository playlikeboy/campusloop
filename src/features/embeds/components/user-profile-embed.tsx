"use client";

import { Check, School, UserPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import useSWR, { mutate } from "swr";
import { Avatar, AvatarFallback, AvatarImage } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { trackFollow } from "@/lib/browser/ga4";
import { fetcher } from "@/lib/browser/api";
import { getAvatarUrl } from "@/lib/utils";

interface UserProfileEmbedProps {
  username: string;
}

interface PublicProfile {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  institution?: {
    id: string;
    name: string;
    slug?: string;
  } | null;
  branch?: string | null;
  year?: number | null;
  points?: number;
  isFollowing?: boolean;
}

export function UserProfileEmbed({ username }: UserProfileEmbedProps) {
  const { data: profile, isLoading } = useSWR<PublicProfile>(
    username ? `/api/profile/${username}` : null,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 60000 }
  );

  const [isFollowing, setIsFollowing] = useState(false);
  const [isMutating, setIsMutating] = useState(false);

  if (isLoading) {
    return (
      <div className="mt-3 p-3 rounded-lg border border-border bg-surface-muted animate-pulse flex items-center gap-3">
        <div className="size-10 rounded-full bg-surface-muted" />
        <div className="space-y-1.5 flex-1">
          <div className="h-3.5 bg-surface-muted rounded-md w-32" />
          <div className="h-3 bg-surface-muted rounded-md w-24" />
        </div>
      </div>
    );
  }

  if (!profile || (profile as any).error) return null;

  async function handleToggleFollow(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (isMutating) return;

    const nextState = !isFollowing;
    setIsFollowing(nextState);
    setIsMutating(true);

    try {
      const res = await fetch(`/api/profile/${username}/follow`, { method: nextState ? "POST" : "DELETE" });
      if (!res.ok) throw new Error(`Follow failed with ${res.status}`);
      if (nextState) {
        trackFollow(username);
        toast.success(`Following @${username}`);
      } else {
        toast.info(`Unfollowed @${username}`);
      }
      mutate("/api/profile/suggested");
      mutate("/api/profile/following");
    } catch {
      setIsFollowing(!nextState);
      toast.error("Couldn't update. Try again.");
    } finally {
      setIsMutating(false);
    }
  }

  const avatar = getAvatarUrl(profile.avatarUrl, profile.username);

  return (
    <Link
      href={`/@${profile.username}`}
      onClick={(e) => e.stopPropagation()}
      className="mt-3 block rounded-lg border border-border bg-surface hover:bg-surface-muted transition-ui p-3.5 shadow-xs group"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <Avatar className="size-11 shrink-0 border border-border">
            <AvatarImage src={avatar} alt={profile.displayName} />
            <AvatarFallback className="font-bold text-xs">{profile.displayName[0]}</AvatarFallback>
          </Avatar>

          <div className="min-w-0">
            <h4 className="line-clamp-2 break-words text-sm leading-snug font-bold text-fg group-hover:underline">
              {profile.displayName}
            </h4>
            <p className="truncate text-xs text-fg-muted">@{profile.username}</p>

            {profile.institution?.name ? (
              <p className="mt-0.5 flex min-w-0 items-center gap-1 text-xs font-medium text-fg-muted">
                <School className="size-3 shrink-0 text-fg-muted" />
                {/* One span, so the college and branch shorten together with an ellipsis. */}
                <span className="min-w-0 truncate">
                  {profile.institution.name.split(",")[0]}
                  {profile.branch ? ` · ${profile.branch}` : ""}
                </span>
              </p>
            ) : profile.bio ? (
              <p className="text-xs text-fg-muted line-clamp-1 mt-0.5">{profile.bio}</p>
            ) : null}
          </div>
        </div>

        <Button
          size="row"
          variant={isFollowing ? "ghost" : "primary"}
          onClick={handleToggleFollow}
          disabled={isMutating}
          aria-pressed={isFollowing}
          className={isFollowing ? "text-fg-muted" : undefined}
        >
          {isFollowing ? (
            <>
              <Check aria-hidden="true" />
              <span>Following</span>
            </>
          ) : (
            <>
              <UserPlus aria-hidden="true" className="max-sm:hidden" />
              <span>Follow</span>
            </>
          )}
        </Button>
      </div>
    </Link>
  );
}
