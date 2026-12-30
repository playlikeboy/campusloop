"use client";

import { AiBadge } from "@/components/ui/ai-badge";
import { MAX_COMMENT_CHARS } from "@/constants/feed";
import { Copy, Flag, Link2, MoreHorizontal, Pin, Trash2, VenetianMask } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  AnimatedIcon,
  AnimateHeart,
  AnimateMessageCircle,
  useIconHandle,
} from "@/components/ui/animated-icon";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { CommentAudienceToggle } from "@/components/post/comment-composer-parts";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  detectMentionTrigger,
  MentionSuggestions,
  type TriggerContext,
} from "@/components/ui/mention-autocomplete";
import { RichText } from "@/components/ui/rich-text";
import { PlanFlair } from "@/components/plans/plan-flair";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import type { Comment } from "@/db/schema";
import { trackVote } from "@/lib/analytics/ga4";
import { pinComment, voteComment } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { sounds } from "@/lib/sounds";
import { isCollegeVerifiedUser } from "@/lib/user-verification";
import { cn, formatTimeAgo, getAvatarUrl, initialOf } from "@/lib/utils";

// Only loaded once someone opens it.
const ReportDialog = dynamic(() => import("@/components/ui/report-dialog").then((m) => m.ReportDialog), {
  ssr: false,
});

export type CommentWithAuthor = Omit<Comment, "createdAt" | "updatedAt"> & {
  createdAt: Date | string;
  updatedAt?: Date | string;
  likesCount?: number;
  repliesCount?: number;
  isPinned?: boolean;
  hasLiked?: boolean;
  imageUrl?: string | null;
  replyToUserId?: string | null;
  replyToUser?: {
    id?: string;
    username?: string | null;
    displayName?: string | null;
  } | null;
  author: {
    id?: string;
    username?: string | null;
    displayName?: string | null;
    avatarUrl?: string | null;
    points?: number | null;
    institutionId?: string | null;
    role?: string | null;
    isCollegeVerified?: boolean | null;
    plan?: string | null;
    planExpiresAt?: Date | string | null;
  } | null;
};

/** Compact action in a comment row: 32px to the eye, 44px to the thumb. */
const ROW_ACTION =
  "relative inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2 text-xs font-medium text-fg-muted transition-ui hover:bg-surface-muted hover:text-fg after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] outline-none focus-visible:ring-2 focus-visible:ring-ring";

interface CommentItemProps {
  comment: CommentWithAuthor;
  postId?: string;
  depth?: number;
  isPostAuthor?: boolean;
  canPin?: boolean;
  hasReplies?: boolean;
  onReply: (id: string) => void;
  replyingToId: string | null;
  replyBody: string;
  setReplyBody: (v: string) => void;
  setReplyingToId: (v: string | null) => void;
  replyIsAnon: boolean;
  setReplyIsAnon: (v: boolean) => void;
  isSubmitting: boolean;
  submitReply: (parentId: string) => void;
  /** The viewer wrote this comment or is staff: show Delete in the menu. */
  canDelete?: boolean;
  /** Called after the server deleted the comment, so the list can drop it. */
  onDeleted?: (commentId: string) => void;
}

export function CommentItem({
  comment,
  postId,
  depth = 0,
  isPostAuthor = false,
  canPin = false,
  hasReplies = false,
  onReply,
  replyingToId,
  replyBody,
  setReplyBody,
  setReplyingToId,
  replyIsAnon,
  setReplyIsAnon,
  isSubmitting,
  submitReply,
  canDelete = false,
  onDeleted,
}: CommentItemProps) {
  const [liked, setLiked] = useState(Boolean(comment.hasLiked));
  const [likesCount, setLikesCount] = useState(comment.likesCount || 0);
  const [isPinned, setIsPinned] = useState(Boolean(comment.isPinned));
  const [showMenu, setShowMenu] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [replyMentionTrigger, setReplyMentionTrigger] = useState<TriggerContext | null>(null);
  const [lastTap, setLastTap] = useState(0);
  const [showHeartBurst, setShowHeartBurst] = useState(false);

  const replyInputRef = useRef<HTMLTextAreaElement | null>(null);
  const reply = useIconHandle();
  const like = useIconHandle();

  useEffect(() => {
    setLiked(Boolean(comment.hasLiked));
    setLikesCount(comment.likesCount || 0);
    setIsPinned(Boolean(comment.isPinned));
  }, [comment.hasLiked, comment.likesCount, comment.isPinned]);

  const isAnon = comment.isAnonymous;
  const displayName = isAnon ? "Anonymous Student" : comment.author?.displayName || "Student";
  const handle = isAnon ? comment.pseudonym || "anonymous" : comment.author?.username || "student";
  const fallback: React.ReactNode = isAnon ? (
    <VenetianMask className="size-4" aria-hidden />
  ) : (
    initialOf(comment.author?.displayName, "S")
  );
  const avatarUrl = isAnon
    ? ""
    : getAvatarUrl(comment.author?.avatarUrl, comment.author?.username ?? "student");
  const isVerified = !isAnon && isCollegeVerifiedUser(comment.author);

  const isReplying = replyingToId === comment.id;

  async function handleToggleLike() {
    const nextLiked = !liked;
    const nextCount = nextLiked ? likesCount + 1 : Math.max(0, likesCount - 1);
    setLiked(nextLiked);
    setLikesCount(nextCount);

    if (nextLiked) {
      sounds.pop();
      haptics.medium();
    } else {
      sounds.tap();
      haptics.light();
    }

    const targetPostId = postId || comment.postId;
    if (!targetPostId) return;

    try {
      const res = await voteComment(targetPostId, comment.id);
      if (res && typeof res.likesCount === "number") {
        setLikesCount(res.likesCount);
        setLiked(res.hasLiked);
        trackVote("comment", { item_id: comment.id, direction: res.hasLiked ? "up" : "remove" });
      }
    } catch {
      // Revert on failure
      setLiked(liked);
      setLikesCount(likesCount);
      toast.error("Couldn't react. Try again.");
    }
  }

  // Instagram-style double tap to like
  function handleDoubleTap() {
    const now = Date.now();
    const DOUBLE_TAP_DELAY = 300;
    if (now - lastTap < DOUBLE_TAP_DELAY) {
      if (!liked) {
        handleToggleLike();
      }
      setShowHeartBurst(true);
      setTimeout(() => setShowHeartBurst(false), 800);
    }
    setLastTap(now);
  }

  async function handleTogglePin() {
    setShowMenu(false);
    const targetPostId = postId || comment.postId;
    if (!targetPostId) return;

    try {
      const res = await pinComment(targetPostId, comment.id);
      setIsPinned(res.isPinned);
      toast.success(res.isPinned ? "Pinned to top" : "Unpinned");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't pin. Try again.");
    }
  }

  async function handleDeleteComment() {
    setShowMenu(false);
    const targetPostId = postId || comment.postId;
    if (!targetPostId) return;
    if (typeof window !== "undefined" && !window.confirm("Delete this comment? You can't undo this.")) return;
    try {
      const res = await fetch(`/api/posts/${targetPostId}/comments/${comment.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Couldn't delete the comment. Try again.");
      }
      toast.success("Comment deleted");
      onDeleted?.(comment.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't delete the comment. Try again.");
    }
  }

  async function handleCopyCommentLink() {
    const targetPostId = postId || comment.postId;
    if (!targetPostId) {
      toast.error("Couldn't make a link for this comment.");
      return;
    }
    const commentUrl = `https://campusloop.space/post/${targetPostId}/comment/${comment.id}`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(commentUrl);
        toast.success("Link copied");
      } catch {
        toast.error("Couldn't copy the link.");
      }
    } else {
      toast.error("Copying isn't supported in this browser.");
    }
  }

  function handleReplyInputChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const val = e.target.value;
    setReplyBody(val);
    const cursor = e.target.selectionStart ?? val.length;
    setReplyMentionTrigger(detectMentionTrigger(val, cursor));
  }

  function handleSelectReplySuggestion(replacement: string, trigger: TriggerContext) {
    const before = replyBody.slice(0, trigger.startIndex);
    const after = replyBody.slice(trigger.endIndex);
    const newText = `${before}${replacement}${after}`;
    setReplyBody(newText);
    setReplyMentionTrigger(null);
    setTimeout(() => {
      if (replyInputRef.current) {
        replyInputRef.current.focus();
        const newPos = before.length + replacement.length;
        replyInputRef.current.setSelectionRange(newPos, newPos);
      }
    }, 0);
  }

  return (
    <div className="relative group select-text" onClick={handleDoubleTap}>
      {/* Pinned indicator banner */}
      {isPinned && depth === 0 && (
        <div className="mb-0.5 flex w-fit items-center gap-1 pl-12 text-xs font-medium text-fg-muted">
          <Pin className="size-3 rotate-45 shrink-0" aria-hidden />
          <span>Pinned</span>
        </div>
      )}

      {/* Threads Vertical Thread Connector Line */}
      {hasReplies && depth === 0 && (
        <div className="absolute left-4.5 top-12 bottom-0 w-px bg-border -z-0" aria-hidden />
      )}

      <div
        className={cn(
          "relative flex gap-3 py-3 text-fg",
          depth > 0 &&
            "pl-8 sm:pl-10 before:absolute before:left-4.5 before:top-0 before:bottom-6 before:w-px before:bg-border"
        )}
      >
        {/* Double-tap heart burst effect */}
        {showHeartBurst && (
          <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none animate-in fade-in zoom-in-50 duration-200">
            <div className="rounded-full bg-overlay p-3">
              <AnimatedIcon
                icon={AnimateHeart}
                animation="beat"
                size={36}
                className="fill-danger text-danger"
              />
            </div>
          </div>
        )}

        {/* Avatar */}
        <div className="shrink-0 relative z-10">
          {!isAnon ? (
            <Link href={`/@${handle}`}>
              <Avatar className="size-9 rounded-full transition-opacity hover:opacity-90">
                <AvatarImage src={avatarUrl || ""} />
                <AvatarFallback className="bg-surface-muted text-xs font-semibold text-fg-muted">
                  {fallback}
                </AvatarFallback>
              </Avatar>
            </Link>
          ) : (
            <Avatar className="size-9 rounded-full">
              <AvatarFallback className="bg-surface-muted text-fg-muted">{fallback}</AvatarFallback>
            </Avatar>
          )}
        </div>

        {/* Comment Body & Header */}
        <div className="min-w-0 flex-1 space-y-1">
          {/* Header Row */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-fg-subtle">
              {!isAnon ? (
                <Link href={`/@${handle}`} className="truncate text-sm font-semibold text-fg hover:underline">
                  {displayName}
                </Link>
              ) : (
                <span className="truncate text-sm font-semibold text-fg">{displayName}</span>
              )}

              {!isAnon && <AiBadge user={comment.author} size="xs" />}
              {isVerified && <VerifiedBadge size="xs" />}
              {!isAnon && <PlanFlair holder={comment.author} className="h-4 px-1 text-[10px]" />}

              {/* OP / Author Badge */}
              {isPostAuthor && (
                <span className="rounded-full bg-brand-subtle px-1.5 py-px text-xs font-medium text-brand-text">
                  OP
                </span>
              )}

              <span className="truncate">@{handle}</span>

              <span aria-hidden>·</span>

              <span className="shrink-0 tabular-nums">
                {formatTimeAgo(comment.createdAt)}
              </span>
            </div>

            {/* Options Menu */}
            <DropdownMenu open={showMenu} onOpenChange={setShowMenu}>
              <DropdownMenuTrigger
                onClick={(e) => e.stopPropagation()}
                className="cl-interactive -my-2.5 -mr-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-fg-muted transition-ui hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Comment options"
              >
                <MoreHorizontal className="size-5" aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                {canPin && depth === 0 && (
                  <DropdownMenuItem onClick={handleTogglePin}>
                    <Pin className="rotate-45" aria-hidden />
                    {isPinned ? "Unpin comment" : "Pin to top"}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={handleCopyCommentLink}>
                  <Link2 aria-hidden />
                  Copy link
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={async () => {
                    if (typeof navigator !== "undefined" && navigator.clipboard) {
                      try {
                        await navigator.clipboard.writeText(comment.body || "");
                        toast.success("Text copied");
                      } catch {
                        toast.error("Couldn't copy the text.");
                      }
                    }
                  }}
                >
                  <Copy aria-hidden />
                  Copy text
                </DropdownMenuItem>
                {canDelete ? (
                  <DropdownMenuItem variant="danger" onClick={handleDeleteComment}>
                    <Trash2 aria-hidden />
                    Delete comment
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem variant="danger" onClick={() => setShowReport(true)}>
                    <Flag aria-hidden />
                    Report comment
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Replying to indicator */}
          {comment.replyToUser && (
            <div className="flex items-center gap-1 text-xs text-fg-subtle">
              <span>Replying to</span>
              <span className="font-medium text-brand-text">@{comment.replyToUser.username}</span>
            </div>
          )}

          {/* Comment Content */}
          <div className="text-sm leading-relaxed text-fg break-words">
            <RichText content={comment.body} />
          </div>

          {/* Attached Image Preview */}
          {comment.imageUrl && (
            <div className="mt-2 max-w-60 overflow-hidden rounded-md border border-border bg-surface-muted">
              <img
                src={comment.imageUrl}
                alt="Comment attachment"
                className="max-h-60 w-full cursor-pointer object-cover transition-opacity hover:opacity-95"
                loading="lazy"
                onClick={(e) => {
                  e.stopPropagation();
                  window.open(comment.imageUrl || "", "_blank");
                }}
              />
            </div>
          )}

          {/* Action Row */}
          <div className="-ml-2 flex items-center gap-1 text-xs text-fg-muted select-none">
            {/* Reply Button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                sounds.tap();
                haptics.light();
                if (isReplying) {
                  setReplyingToId(null);
                } else {
                  onReply(comment.id);
                  setReplyBody(`@${handle} `);
                }
              }}
              {...reply.handlers}
              className={ROW_ACTION}
            >
              <div className="flex items-center justify-center">
                <AnimatedIcon
                  ref={reply.ref}
                  icon={AnimateMessageCircle}
                  animation="pop"
                  size={15}
                  animateOnHover={false}
                />
              </div>
              <span>Reply</span>
            </button>

            {/* Like / Heart Button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleToggleLike();
              }}
              {...like.handlers}
              aria-label={liked ? "Unlike comment" : "Like comment"}
              aria-pressed={liked}
              className={cn(ROW_ACTION, "group/like", liked && "text-danger hover:text-danger")}
            >
              <div className="flex items-center justify-center">
                <AnimatedIcon
                  ref={like.ref}
                  icon={AnimateHeart}
                  animation="beat"
                  size={15}
                  animateOnHover={false}
                  playKey={liked}
                  iconClassName={cn(
                    "transition-colors",
                    liked ? "fill-danger text-danger" : "text-fg-muted group-hover/like:text-danger"
                  )}
                />
              </div>
              {likesCount > 0 && <span className="tabular-nums">{likesCount}</span>}
            </button>

            {/* Copy link to comment / Share Button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleCopyCommentLink();
              }}
              className={ROW_ACTION}
              title="Copy link to comment"
              aria-label="Copy link to comment"
            >
              <Link2 className="size-4" aria-hidden />
              <span>Share</span>
            </button>
          </div>

          {/* Inline Reply Composer */}
          {isReplying && (
            <div className="relative pt-2 space-y-2" onClick={(e) => e.stopPropagation()}>
              <MentionSuggestions
                trigger={replyMentionTrigger}
                onSelect={handleSelectReplySuggestion}
                onClose={() => setReplyMentionTrigger(null)}
                className="bottom-full mb-2 left-0"
              />

              <div className="space-y-2 rounded-lg bg-surface-muted p-3 transition-ui focus-within:bg-surface focus-within:ring-1 focus-within:ring-border-strong">
                <p className="text-xs text-fg-muted">
                  Replying to <span className="font-semibold text-fg">@{handle}</span>
                </p>

                <textarea
                  ref={replyInputRef}
                  maxLength={MAX_COMMENT_CHARS}
                  value={replyBody}
                  onChange={handleReplyInputChange}
                  placeholder="Write a reply…"
                  aria-label={`Reply to @${handle}`}
                  rows={2}
                  className="w-full resize-none bg-transparent text-base leading-relaxed text-fg placeholder:text-fg-subtle outline-none sm:text-sm"
                  autoFocus
                />

                <div className="flex items-center justify-between gap-2">
                  <CommentAudienceToggle anonymous={replyIsAnon} onToggle={() => setReplyIsAnon(!replyIsAnon)} />

                  <div className="flex items-center gap-1.5">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setReplyingToId(null)}>
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={isSubmitting || !replyBody.trim()}
                      onClick={() => {
                        sounds.send();
                        haptics.medium();
                        submitReply(comment.id);
                      }}
                    >
                      Reply
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Clicks in the dialog bubble up here too; they must not count as a double tap on the comment. */}
      {showReport && (
        <div onClick={(e) => e.stopPropagation()}>
          <ReportDialog
            postId={postId || comment.postId}
            commentId={comment.id}
            isOpen={showReport}
            onClose={() => setShowReport(false)}
          />
        </div>
      )}
    </div>
  );
}
