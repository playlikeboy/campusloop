"use client";

import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { type AuthRequiredAction, notifyAuthRequired } from "@/features/auth/components/auth-required-overlay";
import {
  AnimateBookmark,
  AnimatedIcon,
  AnimateFlame,
  AnimateMessageCircle,
  AnimateRepeat2,
  AnimateShare,
  useIconHandle,
} from "@/ui/animated-icon";
import type { FeedPost } from "@/lib/feed/feed-post";
import { useProfile } from "@/features/session/hooks/use-profile";
import { haptics } from "@/lib/browser/haptics";
import { sounds } from "@/lib/browser/sounds";
import { cn } from "@/lib/utils";

/** 44px tap target around a 36px pill, so the row stays light but easy to hit. */
const PILL_TARGET =
  "group flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full px-1 transition-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
const PILL =
  "flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold tabular-nums transition-ui group-hover:bg-surface-sunken";
const ICON_TARGET =
  "flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-full px-2 transition-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95";

interface FeedCardActionsProps {
  post: FeedPost;
  userVote: number;
  votesCount: number;
  commentsCount?: number;
  currentUserId?: string;
  onVote: () => void;
  /** Resolves to false when the repost failed. */
  onInstantRepost: () => Promise<boolean>;
  onShare: () => void;
  onOpenComments?: () => void;
  onOpenLikes?: () => void;
}

export function FeedCardActions({
  post,
  userVote,
  votesCount,
  commentsCount,
  currentUserId,
  onVote,
  onInstantRepost,
  onShare,
  onOpenComments,
  onOpenLikes,
}: FeedCardActionsProps) {
  const { profile } = useProfile();
  const isAuthenticated = Boolean(currentUserId || profile?.userId);
  const [repostSpin, setRepostSpin] = useState(false);
  const [hasReposted, setHasReposted] = useState(false);
  const [isSaved, setIsSaved] = useState(Boolean(post.isSaved));

  useEffect(() => {
    setIsSaved(Boolean(post.isSaved));
  }, [post.isSaved]);

  const reply = useIconHandle();
  const repost = useIconHandle();
  const like = useIconHandle();
  const bookmark = useIconHandle();
  const share = useIconHandle();
  const displayCommentsCount = commentsCount ?? post.commentsCount;

  function requireAuth(action: AuthRequiredAction, callback: () => void) {
    if (!isAuthenticated) {
      notifyAuthRequired(action);
      return;
    }
    callback();
  }

  function triggerRepostAnimation(e: React.MouseEvent) {
    e.stopPropagation();
    requireAuth("repost", () => {
      if (hasReposted) return;
      setRepostSpin(true);
      setHasReposted(true);
      setTimeout(() => setRepostSpin(false), 320);
      void onInstantRepost().then((reposted) => {
        if (!reposted) setHasReposted(false);
      });
    });
  }

  async function handleToggleSave(e: React.MouseEvent) {
    e.stopPropagation();
    if (!isAuthenticated) {
      notifyAuthRequired("save");
      return;
    }

    const nextState = !isSaved;
    setIsSaved(nextState);
    sounds.pop();
    haptics.light();

    try {
      const res = await fetch(`/api/posts/${post.id}/save`, {
        method: nextState ? "POST" : "DELETE",
      });
      if (!res.ok) throw new Error("Failed to update save status");
      if (nextState) {
        toast.success("Saved");
      } else {
        toast.info("Removed from saved");
      }
    } catch {
      setIsSaved(!nextState);
      toast.error("Couldn't save. Try again.");
    }
  }

  const isLiked = userVote === 1;
  const effectiveVotesCount = isLiked && votesCount <= 0 ? 1 : votesCount;

  const counts = post as { sharesCount?: number; repostsCount?: number };
  const shareCount = counts.sharesCount || counts.repostsCount;

  return (
    <div
      className="-mx-1 flex items-center justify-between gap-1 select-none sm:-mx-1.5"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Voting and talking are what a post is for, so they get filled pills. The rest are plain icons. */}
      <div className="flex min-w-0 items-center">
        <motion.button
          whileTap={{ scale: 0.9 }}
          type="button"
          onClick={() => requireAuth("like", onVote)}
          {...like.handlers}
          className={cn(PILL_TARGET, isLiked ? "text-brand-text" : "text-fg-muted hover:text-fg")}
          aria-pressed={isLiked}
          aria-label={
            isLiked ? `Liked, ${effectiveVotesCount} likes. Tap to unlike` : `Like, ${effectiveVotesCount} likes`
          }
        >
          <span className={cn(PILL, isLiked ? "bg-brand-subtle" : "bg-surface-muted")}>
            <motion.span
              className="flex"
              animate={
                isLiked
                  ? { scale: [1, 1.45, 0.9, 1.15, 1], rotate: [0, -10, 10, -5, 0] }
                  : { scale: 1, rotate: 0 }
              }
              transition={{ duration: 0.42, ease: [0.175, 0.885, 0.32, 1.275] }}
            >
              <AnimatedIcon
                ref={like.ref}
                icon={AnimateFlame}
                animation="pop"
                size={18}
                animateOnHover={false}
                playKey={isLiked}
                iconClassName={cn("transition-colors", isLiked && "fill-brand")}
              />
            </motion.span>
            {effectiveVotesCount > 0 && (
              <span
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenLikes?.();
                }}
                title="See who liked this"
                className="hover:underline"
              >
                {effectiveVotesCount}
              </span>
            )}
          </span>
        </motion.button>

        <button
          type="button"
          onClick={() => requireAuth("comment", () => onOpenComments?.())}
          {...reply.handlers}
          className={cn(PILL_TARGET, "text-fg-muted hover:text-fg")}
          aria-label={displayCommentsCount ? `Comments, ${displayCommentsCount}` : "Comment"}
        >
          <span className={cn(PILL, "bg-surface-muted")}>
            <AnimatedIcon ref={reply.ref} icon={AnimateMessageCircle} animation="pop" size={18} animateOnHover={false} />
            {displayCommentsCount ? displayCommentsCount : "Reply"}
          </span>
        </button>
      </div>

      <div className="flex items-center">
        <button
          type="button"
          onClick={onShare}
          {...share.handlers}
          className={cn(ICON_TARGET, "text-fg-muted hover:bg-surface-muted hover:text-fg")}
          aria-label="Share"
        >
          <AnimatedIcon ref={share.ref} icon={AnimateShare} animation="nudge-up" size={18} animateOnHover={false} />
          {shareCount ? <span className="text-sm font-medium tabular-nums">{shareCount}</span> : null}
        </button>

        <button
          type="button"
          onClick={triggerRepostAnimation}
          {...repost.handlers}
          aria-pressed={hasReposted}
          className={cn(
            ICON_TARGET,
            hasReposted ? "text-brand-text" : "text-fg-muted hover:bg-surface-muted hover:text-fg"
          )}
          aria-label={hasReposted ? "Reposted" : "Repost"}
        >
          <AnimatedIcon
            ref={repost.ref}
            icon={AnimateRepeat2}
            animation="nudge-right"
            size={18}
            animateOnHover={false}
            className={cn("transition-transform duration-300 ease-out", repostSpin && "rotate-180")}
          />
        </button>

        <motion.button
          whileTap={{ scale: 0.85 }}
          type="button"
          onClick={handleToggleSave}
          {...bookmark.handlers}
          className={cn(ICON_TARGET, isSaved ? "text-brand-text" : "text-fg-muted hover:bg-surface-muted hover:text-fg")}
          aria-pressed={isSaved}
          aria-label={isSaved ? "Saved. Tap to remove" : "Save post"}
        >
          <AnimatedIcon
            ref={bookmark.ref}
            icon={AnimateBookmark}
            animation="lift"
            size={18}
            animateOnHover={false}
            playKey={isSaved}
            iconClassName={cn("transition-colors", isSaved && "fill-brand")}
          />
        </motion.button>
      </div>
    </div>
  );
}
