"use client";

import { Share2 } from "lucide-react";
import { toast } from "sonner";
import { trackShare } from "@/lib/browser/ga4";
import { Button } from "@/ui/button";

export interface ShareEpisodeProps {
  path: string;
  title: string;
  /** Name for analytics, such as "daksha-1". */
  item: string;
  variant?: "outline" | "ghost";
}

/** Opens the share sheet of the phone. On a computer it copies the link. */
export function ShareEpisode({ path, title, item, variant = "outline" }: ShareEpisodeProps) {
  const share = async () => {
    const url = `${window.location.origin}${path}`;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        trackShare("native", "episode", item);
        return;
      }
      await navigator.clipboard.writeText(url);
      trackShare("copy_link", "episode", item);
      toast.success("Link copied");
    } catch (error) {
      // Closing the share sheet is not a failure.
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.error("The link could not be shared. Copy it from the address bar.");
    }
  };
  return (
    <Button variant={variant} onClick={share}>
      <Share2 aria-hidden="true" />
      Share
    </Button>
  );
}
