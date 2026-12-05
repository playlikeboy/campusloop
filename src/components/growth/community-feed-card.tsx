"use client";

import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CommunityLinks } from "./community-links";

const DISMISS_KEY = "cl:community-card-dismissed";

/** One-time card in the mobile feed (the desktop rail already has these links). Hidden for good once closed. */
export function CommunityFeedCard({ className }: { className?: string }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      setVisible(window.localStorage.getItem(DISMISS_KEY) !== "1");
    } catch {
      setVisible(false);
    }
  }, []);

  if (!visible) return null;

  function dismiss() {
    setVisible(false);
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Private mode: the card just comes back next visit.
    }
  }

  return (
    <section
      aria-labelledby="community-card-title"
      className={cn("relative rounded-lg border border-border bg-surface p-4 lg:hidden", className)}
    >
      <h2 id="community-card-title" className="pr-10 font-semibold text-fg">
        Join the CampusLoop community
      </h2>
      <p className="mt-0.5 pr-8 text-sm text-fg-muted">
        Students from every college on Telegram. Events, internships, study help and memes.
      </p>
      <CommunityLinks placement="feed_card" className="mt-3" showConnect />
      <Button variant="ghost" size="icon-sm" onClick={dismiss} aria-label="Hide this card" className="absolute top-2 right-2">
        <X />
      </Button>
    </section>
  );
}
