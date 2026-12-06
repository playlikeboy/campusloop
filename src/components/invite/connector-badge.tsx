import { Crown, Medal, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { connectorTier } from "@/lib/invite-loop/rules";
import { cn } from "@/lib/utils";

const ICONS = { connector_1: Users, connector_3: Medal, connector_10: Crown } as const;

/**
 * "Connector", "Campus Ambassador" or "Founding Legend" next to a member's
 * name, from their count of friends who joined with their invite link.
 * Renders nothing under 1 invite.
 */
export function ConnectorBadge({ invites, className }: { invites: number | null | undefined; className?: string }) {
  const tier = connectorTier(invites);
  if (!tier) return null;
  const Icon = ICONS[tier.key];
  const count = Number(invites) || 0;
  return (
    <Badge
      variant="reward"
      className={cn("text-xs", className)}
      title={`${count} ${count === 1 ? "friend" : "friends"} joined from their invite link`}
    >
      <Icon aria-hidden />
      {tier.title}
    </Badge>
  );
}
