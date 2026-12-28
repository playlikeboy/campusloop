"use client";

import { Bookmark, Flame, MessageCircle, Repeat2, Share2 } from "lucide-react";
import { motion } from "motion/react";
import { AnimatedIcon } from "@/components/ui/animated-icon";
import { cn } from "@/lib/utils";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const PILL = cn(
  "flex h-11 cursor-pointer items-center gap-1.5 rounded-full px-4 text-sm font-semibold tabular-nums transition-ui active:scale-95",
  FOCUS
);
const ICON = cn(
  "flex size-11 cursor-pointer items-center justify-center rounded-full transition-ui hover:bg-surface-muted active:scale-95",
  FOCUS
);

type PostPageActionsProps = {
  isLiked: boolean;
  votesCount: number;
  commentsCount: number;
  isReposted: boolean;
  repostSpin: boolean;
  isSaved: boolean;
  onLike: () => void;
  onOpenComments: () => void;
  onRepost: () => void;
  onToggleSave: () => void;
  onShare: () => void;
};

/** The post page's action row. Same order and weight as the feed card, with larger targets. */
export function PostPageActions({
  isLiked,
  votesCount,
  commentsCount,
  isReposted,
  repostSpin,
  isSaved,
  onLike,
  onOpenComments,
  onRepost,
  onToggleSave,
  onShare,
}: PostPageActionsProps) {
  return (
    <div className="flex shrink-0 items-center justify-between gap-1 border-t border-border px-3 py-2 select-none sm:px-4">
      <div className="flex items-center gap-2">
        <motion.button
          type="button"
          onClick={onLike}
          aria-pressed={isLiked}
          aria-label={isLiked ? `Unlike post, ${votesCount} likes` : `Like post, ${votesCount} likes`}
          whileTap={{ scale: 0.9 }}
          className={cn(
            PILL,
            isLiked ? "bg-brand-subtle text-brand-text" : "bg-surface-muted text-fg-muted hover:bg-surface-sunken hover:text-fg"
          )}
        >
          <motion.span
            key={isLiked ? "liked" : "not-liked"}
            className="flex"
            initial={isLiked ? { scale: 0.7 } : { scale: 1 }}
            animate={
              isLiked ? { scale: [1, 1.45, 0.9, 1.15, 1], rotate: [0, -12, 12, -5, 0] } : { scale: 1, rotate: 0 }
            }
            transition={{ duration: 0.45, ease: [0.175, 0.885, 0.32, 1.275] }}
          >
            <Flame className={cn("size-5", isLiked && "fill-brand")} aria-hidden="true" />
          </motion.span>
          {votesCount}
        </motion.button>

        <button
          type="button"
          onClick={onOpenComments}
          aria-label={commentsCount ? `Comments, ${commentsCount}` : "Comment"}
          className={cn(PILL, "bg-surface-muted text-fg-muted hover:bg-surface-sunken hover:text-fg")}
        >
          <AnimatedIcon icon={MessageCircle} animation="pop" size={20} />
          {commentsCount || "Reply"}
        </button>
      </div>

      <div className="flex items-center">
        <button type="button" onClick={onShare} aria-label="Share post" className={cn(ICON, "text-fg-muted hover:text-fg")}>
          <AnimatedIcon icon={Share2} animation="pop" size={20} />
        </button>
        <button
          type="button"
          onClick={onRepost}
          aria-pressed={isReposted}
          aria-label={isReposted ? "Reposted" : "Repost"}
          className={cn(ICON, isReposted ? "text-brand-text" : "text-fg-muted hover:text-fg")}
        >
          <AnimatedIcon
            icon={Repeat2}
            animation="spin"
            size={20}
            className={cn("transition-transform duration-300 ease-out", repostSpin && "rotate-180 scale-125")}
          />
        </button>
        <button
          type="button"
          onClick={onToggleSave}
          aria-pressed={isSaved}
          aria-label={isSaved ? "Saved. Tap to remove" : "Save post"}
          className={cn(ICON, isSaved ? "text-brand-text" : "text-fg-muted hover:text-fg")}
        >
          <AnimatedIcon icon={Bookmark} animation="lift" size={20} className={cn(isSaved && "fill-brand")} />
        </button>
      </div>
    </div>
  );
}
