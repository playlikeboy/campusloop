"use client";

import { AiBadge } from "@/components/ui/ai-badge";
import { MAX_COMMENT_CHARS } from "@/constants/feed";
import { Copy, Link2, MoreHorizontal, Pin, Trash2, User, VenetianMask } from "lucide-react";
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
import { VerifiedBadge } from "@/components/ui/verified-badge";
import type { Comment } from "@/db/schema";
import { trackVote } from "@/lib/analytics/ga4";
import { pinComment, voteComment } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { sounds } from "@/lib/sounds";
import { isCollegeVerifiedUser } from "@/lib/user-verification";
import { cn, formatTimeAgo, getAvatarUrl, initialOf } from "@/lib/utils";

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
  } | null;
};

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
    <VenetianMask className="size-4 text-brand-text" />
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
        <div className="flex items-center gap-1.5 px-3 py-1 mb-1 text-xs font-semibold text-warning bg-warning/10 rounded-lg w-fit border border-warning/20">
          <Pin className="size-3 fill-warning/30 rotate-45 shrink-0" />
          <span>Pinned</span>
        </div>
      )}

      {/* Threads Vertical Thread Connector Line */}
      {hasReplies && depth === 0 && (
        <div className="absolute left-4.5 top-11 bottom-0 w-0.5 bg-border/50 -z-0" />
      )}

      <div
        className={cn(
          "flex gap-3 py-3 text-foreground transition-colors relative",
          depth > 0 &&
            "pl-8 sm:pl-10 before:absolute before:left-3.5 before:top-0 before:bottom-6 before:w-0.5 before:bg-border/40"
        )}
      >
        {/* Double-tap heart burst effect */}
        {showHeartBurst && (
          <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none animate-in fade-in zoom-in-50 duration-200">
            <div className="p-3 bg-black/40 rounded-full shadow-lg">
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
              <Avatar className="size-9 rounded-full border border-border hover:opacity-90 transition-opacity">
                <AvatarImage src={avatarUrl || ""} />
                <AvatarFallback className="text-xs font-bold bg-muted text-foreground">
                  {fallback}
                </AvatarFallback>
              </Avatar>
            </Link>
          ) : (
            <Avatar className="size-9 rounded-full border border-border bg-muted">
              <AvatarFallback className="text-xs font-bold">{fallback}</AvatarFallback>
            </Avatar>
          )}
        </div>

        {/* Comment Body & Header */}
        <div className="flex-1 min-w-0 space-y-1.5">
          {/* Header Row */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap text-[13px] leading-none">
              {!isAnon ? (
                <Link href={`/@${handle}`} className="font-bold text-foreground hover:underline truncate">
                  {displayName}
                </Link>
              ) : (
                <span className="font-bold text-foreground truncate">{displayName}</span>
              )}

              {!isAnon && <AiBadge user={comment.author} size="xs" />}
              {isVerified && <VerifiedBadge size="xs" />}

              {/* OP / Author Badge */}
              {isPostAuthor && (
                <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-xs font-bold text-primary border border-primary/20">
                  OP
                </span>
              )}

              <span className="text-xs text-muted-foreground truncate">@{handle}</span>

              <span className="text-muted-foreground/60">·</span>

              <span className="text-xs text-muted-foreground/70 shrink-0">
                {formatTimeAgo(comment.createdAt)}
              </span>
            </div>

            {/* Options Menu */}
            <DropdownMenu open={showMenu} onOpenChange={setShowMenu}>
              <DropdownMenuTrigger
                onClick={(e) => e.stopPropagation()}
                className="-my-2 size-10 rounded-full hover:bg-surface-muted text-fg-subtle hover:text-fg flex items-center justify-center transition-ui cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Comment options"
              >
                <MoreHorizontal className="size-4" aria-hidden />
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
                {canDelete && (
                  <DropdownMenuItem variant="danger" onClick={handleDeleteComment}>
                    <Trash2 aria-hidden />
                    Delete comment
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Replying to indicator */}
          {comment.replyToUser && (
            <div className="text-xs text-muted-foreground font-medium flex items-center gap-1">
              <span>Replying to</span>
              <span className="text-primary font-semibold">@{comment.replyToUser.username}</span>
            </div>
          )}

          {/* Comment Content */}
          <div className="text-[14px] leading-relaxed text-foreground break-words font-normal">
            <RichText content={comment.body} />
          </div>

          {/* Attached Image Preview */}
          {comment.imageUrl && (
            <div className="mt-2 max-w-sm rounded-xl overflow-hidden border border-border bg-black/5">
              <img
                src={comment.imageUrl}
                alt="Comment attachment"
                className="max-h-72 w-full object-cover rounded-xl hover:opacity-95 transition-opacity cursor-pointer"
                loading="lazy"
                onClick={(e) => {
                  e.stopPropagation();
                  window.open(comment.imageUrl || "", "_blank");
                }}
              />
            </div>
          )}

          {/* Action Row */}
          <div className="flex items-center gap-6 pt-1 text-xs text-muted-foreground select-none">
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
              className="flex items-center gap-1.5 hover:text-brand transition-colors cursor-pointer group/reply"
            >
              <div className="size-7 rounded-full group-hover/reply:bg-brand/10 flex items-center justify-center transition-colors">
                <AnimatedIcon
                  ref={reply.ref}
                  icon={AnimateMessageCircle}
                  animation="pop"
                  size={15}
                  animateOnHover={false}
                />
              </div>
              <span className="text-xs font-semibold">Reply</span>
            </button>

            {/* Like / Heart Button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleToggleLike();
              }}
              {...like.handlers}
              className={cn(
                "flex items-center gap-1.5 transition-colors cursor-pointer group/like",
                liked ? "text-danger" : "hover:text-danger"
              )}
            >
              <div className="size-7 rounded-full group-hover/like:bg-danger/10 flex items-center justify-center transition-colors">
                <AnimatedIcon
                  ref={like.ref}
                  icon={AnimateHeart}
                  animation="beat"
                  size={15}
                  animateOnHover={false}
                  playKey={liked}
                  iconClassName={cn(
                    "transition-colors",
                    liked ? "fill-danger text-danger" : "text-muted-foreground group-hover/like:text-danger"
                  )}
                />
              </div>
              {likesCount > 0 && <span className="text-xs font-semibold">{likesCount}</span>}
            </button>

            {/* Copy link to comment / Share Button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleCopyCommentLink();
              }}
              className="flex items-center gap-1.5 text-muted-foreground hover:text-brand transition-colors cursor-pointer group/share"
              title="Copy link to comment"
              aria-label="Copy link to comment"
            >
              <div className="size-7 rounded-full group-hover/share:bg-brand/10 flex items-center justify-center transition-colors">
                <Link2 className="size-3.5 text-muted-foreground group-hover/share:text-brand transition-colors" />
              </div>
              <span className="text-xs font-semibold">Share</span>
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

              <div className="rounded-2xl border border-border bg-muted/30 p-3 space-y-2.5">
                <p className="text-xs text-muted-foreground font-medium">
                  Replying to <span className="text-primary font-bold">@{handle}</span>
                </p>

                <textarea
                  ref={replyInputRef}
                  maxLength={MAX_COMMENT_CHARS}
                  value={replyBody}
                  onChange={handleReplyInputChange}
                  placeholder="Write a reply…"
                  rows={2}
                  className="w-full bg-transparent text-base sm:text-xs text-foreground placeholder:text-muted-foreground/60 outline-none resize-none leading-relaxed"
                  autoFocus
                />

                <div className="flex items-center justify-between pt-1 border-t border-border">
                  <button
                    type="button"
                    onClick={() => setReplyIsAnon(!replyIsAnon)}
                    className={cn(
                      "text-xs font-bold px-2 py-0.5 rounded-full transition-colors cursor-pointer inline-flex items-center gap-1",
                      replyIsAnon
                        ? "bg-brand/15 text-brand-text border border-brand-subtle-border/30"
                        : "bg-muted/60 text-muted-foreground"
                    )}
                  >
                    {replyIsAnon ? (
                      <>
                        <VenetianMask className="size-3 text-brand-text" />
                        <span>Anonymous</span>
                      </>
                    ) : (
                      <>
                        <User className="size-3" />
                        <span>Public</span>
                      </>
                    )}
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setReplyingToId(null)}
                      className="px-3 py-1 rounded-full text-xs font-bold text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isSubmitting || !replyBody.trim()}
                      onClick={() => {
                        sounds.send();
                        haptics.medium();
                        submitReply(comment.id);
                      }}
                      className="px-3.5 py-1 rounded-full bg-foreground text-background text-xs font-bold disabled:opacity-40 hover:opacity-90 transition-transform cursor-pointer shadow-2xs active:scale-95"
                    >
                      Reply
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
