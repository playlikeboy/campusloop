"use client";

import { ConnectTelegramButton } from "@/components/telegram/connect-telegram-button";
import { Button } from "@/components/ui/button";
import { InstagramIcon, TelegramIcon } from "@/components/ui/social-icons";
import { SOCIAL_LINKS } from "@/constants/social";
import { gtagEvent } from "@/lib/analytics/ga4";
import { cn } from "@/lib/utils";

const LINKS = [
  { id: "telegram", label: "Join Telegram", icon: TelegramIcon, social: SOCIAL_LINKS.telegram },
  { id: "instagram", label: "Tag on Instagram", icon: InstagramIcon, social: SOCIAL_LINKS.instagram },
] as const;

/**
 * Telegram group + Instagram buttons, 44px tall. `placement` tags the click
 * in analytics (onboarding, invites, more, footer, feed_rail, feed_card).
 */
export function CommunityLinks({
  placement,
  className,
  stacked = false,
  showConnect = false,
}: {
  placement: string;
  className?: string;
  /** One button per row (narrow rails). Default: two equal columns. */
  stacked?: boolean;
  /** Signed-in surfaces only: adds "Connect Telegram" until the account is linked. */
  showConnect?: boolean;
}) {
  return (
    <ul className={cn("gap-2", stacked ? "flex flex-col" : "grid grid-cols-2", className)}>
      {LINKS.map(({ id, label, icon: Icon, social }) => (
        <li key={id} className="min-w-0">
          {/* Grid: icon over label, so "Tag on Instagram" fits a 360px phone without truncating. */}
          <Button
            asChild
            variant="outline"
            size="md"
            className={cn(
              "w-full",
              stacked ? "justify-start" : "h-auto min-h-14 flex-col justify-center gap-1 px-2 py-2 text-sm"
            )}
          >
            <a
              href={social.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${label}, ${social.handle} (opens in a new tab)`}
              onClick={() => gtagEvent("community_link_click", { network: id, placement })}
            >
              <Icon className="size-5 shrink-0" />
              <span className="truncate">{label}</span>
            </a>
          </Button>
        </li>
      ))}
      {showConnect && (
        <li className={cn("min-w-0 empty:hidden", !stacked && "col-span-2")}>
          <ConnectTelegramButton placement={placement} className={stacked ? undefined : "justify-center"} />
        </li>
      )}
    </ul>
  );
}
