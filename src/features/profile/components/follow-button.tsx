"use client";

import { UserCheck, UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/ui/button";
import { apiRequest } from "@/lib/browser/api";
import { haptics } from "@/lib/browser/haptics";
import { sounds } from "@/lib/browser/sounds";
import { cn } from "@/lib/utils";

interface FollowButtonProps {
  username: string;
  displayName?: string;
  initialIsFollowing: boolean;
  /** `sm` is the compact list-row action: quiet once following, short pill to follow. */
  size?: "sm" | "md";
  className?: string;
  onChange?: (isFollowing: boolean, counts?: { followersCount: number; followingCount: number }) => void;
}

interface FollowResponse {
  isFollowing: boolean;
  followersCount: number;
  followingCount: number;
}

export function FollowButton({
  username,
  displayName,
  initialIsFollowing,
  size = "md",
  className,
  onChange,
}: FollowButtonProps) {
  const [isFollowing, setIsFollowing] = useState(initialIsFollowing);
  const [isPending, setIsPending] = useState(false);

  async function toggleFollow() {
    if (isPending) return;

    const next = !isFollowing;
    // Optimistic flip — reverted below if the request fails.
    setIsFollowing(next);
    setIsPending(true);
    onChange?.(next);
    if (next) {
      haptics.medium();
      sounds.pop();
    }

    try {
      const data = await apiRequest<FollowResponse>(
        `/api/profile/${encodeURIComponent(username)}/follow`,
        next ? "POST" : "DELETE"
      );
      setIsFollowing(data.isFollowing);
      onChange?.(data.isFollowing, {
        followersCount: data.followersCount,
        followingCount: data.followingCount,
      });
    } catch (err) {
      setIsFollowing(!next);
      onChange?.(!next);
      const who = displayName || `@${username}`;
      toast.error(
        err instanceof Error && err.message
          ? err.message
          : `Couldn't ${next ? "follow" : "unfollow"} ${who}. Check your connection and try again.`
      );
    } finally {
      setIsPending(false);
    }
  }

  return (
    <Button
      type="button"
      onClick={toggleFollow}
      aria-pressed={isFollowing}
      aria-busy={isPending || undefined}
      variant={isFollowing ? (size === "sm" ? "ghost" : "outline") : "primary"}
      size={size === "sm" ? "row" : "md"}
      className={cn("group/follow", size === "sm" && isFollowing && "text-fg-muted", className)}
    >
      {isFollowing ? (
        <UserCheck aria-hidden="true" />
      ) : (
        <UserPlus aria-hidden="true" className={cn(size === "sm" && "max-sm:hidden")} />
      )}
      {isFollowing ? (
        <>
          <span className="group-hover/follow:hidden">Following</span>
          <span className="hidden group-hover/follow:inline">Unfollow</span>
        </>
      ) : (
        <span>Follow</span>
      )}
    </Button>
  );
}
