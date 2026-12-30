"use client";

import { Link2 } from "lucide-react";
import { Button } from "@/ui/button";
import { gtagEvent } from "@/lib/browser/ga4";
import { cn } from "@/lib/utils";
import { useTelegramLink } from "@/features/telegram/hooks/use-telegram-link";

/**
 * "Connect Telegram" for signed-in members who have not linked yet.
 * Renders nothing when signed out, already linked, or still loading.
 */
export function ConnectTelegramButton({ placement, className }: { placement: string; className?: string }) {
  const { status, busy, connect } = useTelegramLink();
  if (!status || status.linked) return null;
  return (
    <Button
      type="button"
      variant="secondary"
      size="md"
      className={cn("w-full justify-start", className)}
      loading={busy}
      onClick={() => {
        gtagEvent("telegram_connect_click", { placement });
        void connect();
      }}
    >
      <Link2 className="size-5" />
      <span className="truncate">Connect Telegram</span>
    </Button>
  );
}
