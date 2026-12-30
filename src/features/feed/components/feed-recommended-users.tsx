"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import useSWR from "swr";
import { FollowButton } from "@/features/profile/components/follow-button";
import { Avatar, AvatarFallback, AvatarImage } from "@/ui/avatar";
import { fetcher } from "@/lib/browser/api";
import type { RecommendedUser } from "@/server/recommendations/recommended-users";
import { cn } from "@/lib/utils";

interface FeedRecommendedUsersProps {
  className?: string;
}

export function FeedRecommendedUsers({ className }: FeedRecommendedUsersProps) {
  const { data, isLoading } = useSWR<{ users: RecommendedUser[] }>(
    "/api/profile/recommended?limit=8",
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 30000,
    }
  );

  const users = data?.users ?? [];

  if (isLoading && users.length === 0) {
    return (
      <div className={cn("p-4 space-y-3 select-none overflow-hidden max-w-full", className)}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="size-4 rounded-full bg-surface-muted shimmer-effect" />
            <div className="h-4 w-44 rounded-md bg-surface-muted shimmer-effect" />
          </div>
          <div className="h-3 w-16 rounded-md bg-surface-muted shimmer-effect" />
        </div>
        <div className="flex gap-3 overflow-x-auto no-scrollbar py-1 -mx-4 px-4 snap-x">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="w-44 shrink-0 snap-start board-sheet p-3 space-y-2.5"
            >
              <div className="flex items-center gap-2.5">
                <div className="size-10 rounded-full bg-surface-muted shimmer-effect shrink-0" />
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="h-3.5 w-20 rounded bg-surface-muted shimmer-effect" />
                  <div className="h-2.5 w-14 rounded bg-surface-muted shimmer-effect" />
                </div>
              </div>
              <div className="h-5 w-full rounded-full bg-surface-muted shimmer-effect" />
              <div className="h-7 w-full rounded-full bg-surface-muted shimmer-effect" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (users.length === 0) {
    return null;
  }

  return (
    <div className={cn("max-w-full min-w-0 select-none overflow-hidden px-4 py-3 sm:px-1", className)}>
      <div className="flex items-center justify-between">
        <h3 className="sticker-caption pb-0.5 text-xl text-fg">People you may know</h3>
        <Link
          href="/explore"
          className="inline-flex min-h-11 items-center gap-1 px-1 text-sm font-semibold text-brand-text hover:underline underline-offset-4"
        >
          See more
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>

      {/* Horizontal Carousel of Recommended Students */}
      <div className="flex gap-3 overflow-x-auto no-scrollbar py-1 scroll-smooth snap-x snap-mandatory -mx-4 px-4 touch-pan-x">
        {users.map((user) => (
          <div
            key={user.id}
            className="w-48 sm:w-52 snap-start shrink-0 flex flex-col justify-between board-sheet p-3.5 overflow-hidden"
          >
            {/* Top Row: Avatar & Match Badge */}
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-1.5 min-w-0">
                <Link href={`/@${user.username}`} className="shrink-0">
                  <Avatar className="size-11 rounded-full border border-border transition-transform">
                    <AvatarImage src={user.avatarUrl || ""} alt={user.displayName} />
                    <AvatarFallback className="bg-surface-muted text-fg font-bold text-xs">
                      {user.displayName.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                </Link>

                {/* Why we suggest them */}
                <span
                  title={user.matchReason}
                  className="inline-flex items-center rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium text-fg-muted max-w-[110px] truncate shrink leading-tight"
                >
                  <span className="truncate">{user.matchReason}</span>
                </span>
              </div>

              {/* User Metadata */}
              <div className="min-w-0">
                <Link
                  href={`/@${user.username}`}
                  className="font-semibold text-sm text-fg hover:underline truncate block"
                >
                  {user.displayName}
                </Link>
                <p className="text-xs text-fg-muted truncate">@{user.username}</p>

                {/* Institution / Branch subtitle */}
                <p className="text-xs text-fg-muted truncate mt-1">
                  {user.institution?.name?.split(",")[0] || "Student"}
                  {user.branch ? ` · ${user.branch.toUpperCase()}` : ""}
                </p>
              </div>
            </div>

            {/* Action Button */}
            <div className="pt-3">
              <FollowButton
                username={user.username}
                displayName={user.displayName}
                initialIsFollowing={user.isFollowing || false}
                size="sm"
                className="w-full justify-center"
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
