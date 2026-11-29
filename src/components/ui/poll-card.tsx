"use client";

import { useState } from "react";
import { toast } from "sonner";
import { PollSticker } from "@/components/ui/stickers/poll-sticker";
import type { FeedPost } from "@/hooks/use-feed";
import { trackVote } from "@/lib/analytics/ga4";
import { haptics } from "@/lib/haptics";
import { sounds } from "@/lib/sounds";

interface PollCardProps {
  post: FeedPost;
}

/** Feed poll: a flat poll sticker. Vote is optimistic and rolls back if the server says no. */
export function PollCard({ post }: PollCardProps) {
  const [hasVoted, setHasVoted] = useState(post.hasVotedPoll || false);
  const [options, setOptions] = useState(post.pollOptions || []);
  const [isLoading, setIsLoading] = useState(false);

  async function handleVote(optionId: string) {
    if (isLoading || hasVoted) return;
    sounds.tap();
    haptics.light();

    const before = options;
    setIsLoading(true);
    setHasVoted(true);
    setOptions((prev) =>
      prev.map((o) => (o.id === optionId ? { ...o, votesCount: o.votesCount + 1, userVoted: true } : o))
    );

    try {
      const res = await fetch(`/api/posts/${post.id}/poll-vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ optionId }),
      });
      if (!res.ok) {
        // The server says why (poll on hold, already voted, verify to vote): show that, not a network error.
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        const reason = data?.error || "";
        if (/already voted/i.test(reason)) {
          toast.info("You already voted on this poll.");
          return;
        }
        setHasVoted(false);
        setOptions(before);
        toast.error(
          /not currently active/i.test(reason)
            ? "This poll is waiting for review. You can vote once it is live."
            : reason || "Your vote didn't go through. Tap again."
        );
        return;
      }
      trackVote("poll", { item_id: post.id });
    } catch (err) {
      console.error(err);
      setHasVoted(false);
      setOptions(before);
      toast.error("Your vote didn't go through. Check your connection and tap again.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <PollSticker
      variant="flat"
      className="mt-2.5"
      showResults={hasVoted}
      disabled={isLoading}
      onVote={handleVote}
      options={options.map((o) => ({ id: o.id, label: o.text, votes: o.votesCount, chosen: o.userVoted }))}
    />
  );
}
