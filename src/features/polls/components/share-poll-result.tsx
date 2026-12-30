"use client";

import { Share2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/ui/button";
import { trackShare } from "@/lib/browser/ga4";
import type { PollTally } from "@/lib/polls/result";
import type { PollResultPost } from "@/features/polls/lib/poll-result-image";

function sharedMessage(outcome: "shared" | "saved", linkCopied: boolean): string {
  if (outcome === "saved") return linkCopied ? "Image saved and poll link copied." : "Image saved.";
  return linkCopied ? "Poll link copied. Add it to your story with the link sticker." : "Shared.";
}

/** Shares a poll's result as a story image. The drawing code loads on the first press. */
export function SharePollResult({ post, options }: { post: PollResultPost; options: PollTally[] }) {
  const [making, setMaking] = useState(false);

  async function share() {
    if (making) return;
    setMaking(true);
    try {
      const { sharePollResult } = await import("@/features/polls/lib/poll-result-image");
      const { outcome, linkCopied } = await sharePollResult(post, options);
      if (outcome === "cancelled") return;
      toast.success(sharedMessage(outcome, linkCopied));
      trackShare("result_image", "poll", post.id);
    } catch (error) {
      console.error("Sharing a poll result failed:", error);
      toast.error("Couldn't make the image. Try again.");
    } finally {
      setMaking(false);
    }
  }

  return (
    <Button type="button" variant="ghost" size="row" onClick={share} loading={making}>
      {!making && <Share2 aria-hidden />}
      Share result
    </Button>
  );
}
