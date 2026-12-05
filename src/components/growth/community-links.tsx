"use client";

import { ConnectTelegramButton } from "@/components/telegram/connect-telegram-button";
import { Button } from "@/components/ui/button";
import { InstagramIcon, TelegramIcon } from "@/components/ui/social-icons";
import { SOCIAL_LINKS } from "@/constants/social";
import { gtagEvent } from "@/lib/analytics/ga4";
import { cn } from "@/lib/utils";

const LINKS = [
  { id: "telegram", label: "Join on Telegram", icon: TelegramIcon, social: SOCIAL_LINKS.telegram },
  { id: "instagram", label: "Instagram", icon: InstagramIcon, social: SOCIAL_LINKS.instagram },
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
  /** One button per row (narrow rails). Default: side by side, wrapping. */
  stacked?: boolean;
  /** Signed-in surfaces only: adds "Connect Telegram" until the account is linked. */
  showConnect?: boolean;
}) {
  return (
    <ul className={cn("flex gap-2", stacked ? "flex-col" : "flex-wrap", className)}>
      {LINKS.map(({ id, label, icon: Icon, social }) => (
        <li key={id} className={stacked ? undefined : "min-w-0 flex-1 basis-40"}>
          <Button asChild variant="outline" size="md" className="w-full justify-start">
            <a
              href={social.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${id === "instagram" ? "Follow on Instagram" : label}, ${social.handle} (opens in a new tab)`}
              onClick={() => gtagEvent("community_link_click", { network: id, placement })}
            >
              <Icon className="size-5" />
              <span className="truncate">{label}</span>
            </a>
          </Button>
        </li>
      ))}
      {showConnect && (
        <li className={cn("empty:hidden", !stacked && "min-w-0 flex-1 basis-40")}>
          <ConnectTelegramButton placement={placement} />
        </li>
      )}
    </ul>
  );
}
