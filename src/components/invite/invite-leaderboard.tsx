"use client";

import { Trophy } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { CollegeScopeControl } from "@/components/ui/college-scope-control";
import { Skeleton } from "@/components/ui/skeleton";
import { fetcher } from "@/lib/api";
import type { InviteLeader } from "@/lib/referrals/leaderboard";
import { cn } from "@/lib/utils";
import { useInviteLink } from "./use-invite-link";

type Scope = "campus" | "all";

interface LeaderboardResponse {
  scope: Scope;
  leaders: InviteLeader[];
  me: { username: string; invites: number };
}

/** Top connectors on /invites, with the campus / all colleges switch. */
export function InviteLeaderboard() {
  const [scope, setScope] = useState<Scope>("campus");
  const invite = useInviteLink();
  const { data, isLoading, error } = useSWR<LeaderboardResponse>(
    `/api/invites/leaderboard?scope=${scope}`,
    fetcher,
    { keepPreviousData: true, dedupingInterval: 30_000 }
  );

  return (
    <div className="w-full">
      <header className="px-4 pt-4 pb-2 sm:px-1">
        <h2 className="flex items-center gap-2 text-lg text-fg">
          <Trophy className="size-5 text-fg-muted" aria-hidden />
          Top connectors
        </h2>
        <p className="mt-0.5 text-sm text-fg-muted">
          An invite counts when a friend signs up with your link and finishes their profile.
        </p>
      </header>

      <div className="space-y-3 pb-2">
        <div className="px-4 sm:px-0">
          <CollegeScopeControl
            value={scope}
            onChange={setScope}
            collegeName={invite.profile?.institution?.name}
            aria-label="Leaderboard"
          />
        </div>

        {isLoading && !data ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }, (_, i) => `row-${i}`).map((key) => (
              <Skeleton key={key} className="h-14 w-full rounded-lg" />
            ))}
          </div>
        ) : error ? (
          <EmptyState
            size="compact"
            icon={Trophy}
            title="Could not load the leaderboard"
            description="Try again in a minute."
          />
        ) : !data?.leaders.length ? (
          <EmptyState
            size="compact"
            className="py-6"
            icon={Trophy}
            title="Nobody is on the board yet"
            description="Send your link to one friend and you take first place."
          />
        ) : (
          <ol className="divide-y divide-border overflow-clip board-sheet">
            {data.leaders.map((leader) => (
              <LeaderRow key={leader.username} leader={leader} isMe={leader.username === data.me.username} />
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

function LeaderRow({ leader, isMe }: { leader: InviteLeader; isMe: boolean }) {
  return (
    <li className={cn("flex items-center gap-3 px-4 py-3", isMe && "bg-brand-subtle")}>
      <span
        className={cn(
          "w-7 shrink-0 text-center text-sm font-bold tabular-nums",
          leader.rank <= 3 ? "text-reward-text" : "text-fg-muted"
        )}
      >
        {leader.rank}
      </span>
      <Avatar size="sm">
        {leader.avatarUrl ? <AvatarImage src={leader.avatarUrl} alt="" /> : null}
        <AvatarFallback>{leader.displayName.slice(0, 1).toUpperCase()}</AvatarFallback>
      </Avatar>
      <Link href={`/@${leader.username}`} className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-fg">
          {leader.displayName}
          {isMe ? " (you)" : ""}
        </span>
        <span className="block truncate text-xs text-fg-muted">
          {leader.college ?? `@${leader.username}`}
        </span>
      </Link>
      <span className="shrink-0 text-sm font-semibold tabular-nums text-fg">
        {leader.invites}
        <span className="ml-1 font-normal text-fg-muted">{leader.invites === 1 ? "invite" : "invites"}</span>
      </span>
    </li>
  );
}
