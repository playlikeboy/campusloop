"use client";

import { Check, Crown, Medal, Users } from "lucide-react";
import { ConnectorBadge } from "@/components/invite/connector-badge";
import { InviteClassPanel, inviteClassLine, useInviteShare } from "@/components/invite/invite-class";
import { InviteLeaderboard } from "@/components/invite/invite-leaderboard";
import { ACHIEVEMENTS_BY_KEY } from "@/constants/play";
import { CONNECTOR_TIERS, nextConnectorTier } from "@/lib/invite-loop/rules";
import { cn } from "@/lib/utils";

const TIER_ICONS = { connector_1: Users, connector_3: Medal, connector_10: Crown } as const;

/**
 * /invites: "Invite your class" first (prewritten message, WhatsApp, copy,
 * share, story image), then the member's Connector badges and the leaderboard.
 */
export function InviteHub() {
  const { data } = useInviteShare();
  const invites = data?.invites ?? 0;
  const next = nextConnectorTier(invites);

  return (
    <div className="w-full space-y-6">
      <section aria-labelledby="invite-class-title" className="space-y-3 px-4 pt-3">
        <div className="space-y-1">
          <h1 id="invite-class-title" className="text-xl text-fg">
            Invite your class
          </h1>
          <p className="text-sm text-fg-muted">{inviteClassLine(data)}</p>
        </div>
        <InviteClassPanel />
      </section>

      <section aria-labelledby="connector-title" className="mx-4 w-auto space-y-3 rounded-xl border border-border bg-surface p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h2 id="connector-title" className="flex flex-wrap items-center gap-2 text-lg text-fg">
              Your connector badges
              <ConnectorBadge invites={invites} />
            </h2>
            <p className="text-sm text-fg-muted">
              {next
                ? `${next.needed} more ${next.needed === 1 ? "friend" : "friends"} to ${next.tier.title}.`
                : "You've earned every connector badge. Legend."}
            </p>
          </div>
          <p className="shrink-0 text-right">
            <span className="block text-2xl font-bold tabular-nums text-fg">{invites}</span>
            <span className="text-xs text-fg-muted">{invites === 1 ? "friend joined" : "friends joined"}</span>
          </p>
        </div>
        <ol className="grid grid-cols-3 gap-2">
          {CONNECTOR_TIERS.map((tier) => {
            const earned = invites >= tier.invites;
            const Icon = TIER_ICONS[tier.key];
            return (
              <li
                key={tier.key}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-lg border p-3 text-center",
                  earned ? "border-transparent bg-reward-subtle" : "border-border bg-surface-muted"
                )}
              >
                <span
                  className={cn(
                    "flex size-9 items-center justify-center rounded-full",
                    earned ? "bg-reward text-reward-fg" : "bg-surface text-fg-subtle"
                  )}
                  aria-hidden
                >
                  {earned ? <Check className="size-4" /> : <Icon className="size-4" />}
                </span>
                <span className={cn("text-xs font-semibold", earned ? "text-reward-text" : "text-fg")}>{tier.title}</span>
                <span className="text-xs text-fg-muted">
                  {tier.invites} {tier.invites === 1 ? "friend" : "friends"} · +{ACHIEVEMENTS_BY_KEY[tier.key]?.lp ?? 0} LP
                </span>
                <span className="sr-only">{earned ? "Earned" : "Not earned yet"}</span>
              </li>
            );
          })}
        </ol>
      </section>

      <InviteLeaderboard embedded />
    </div>
  );
}
