"use client";

import { AiBadge } from "@/features/ai-buddy/components/ai-badge";
import {
  Heart,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Pin,
  Reply,
  VenetianMask,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import useSWR from "swr";
import { Avatar, AvatarFallback, AvatarImage } from "@/ui/avatar";
import { Button, buttonVariants } from "@/ui/button";
import { EmptyState } from "@/ui/empty-state";
import {
  detectMentionTrigger,
  MentionSuggestions,
  type TriggerContext,
} from "@/features/posts/components/mention-autocomplete";
import { RichText } from "@/features/posts/components/rich-text";
import { SegmentedControl } from "@/ui/segmented-control";
import { CommentAudienceToggle, CommentSendButton } from "@/features/posts/components/comment-composer-parts";
import { lockBodyScroll } from "@/ui/hooks/use-modal-layer";
import { useKeyboardInset } from "@/ui/hooks/use-keyboard-inset";
import { hidesAuthor } from "@/lib/content/confession-privacy";
import type { FeedPost } from "@/lib/feed/feed-post";
import { useProfile } from "@/features/session/hooks/use-profile";
import { trackCommentCreate, trackVote } from "@/lib/browser/ga4";
import { MAX_COMMENT_CHARS } from "@/config/feed";
import { fetcher, voteComment } from "@/lib/browser/api";
import { haptics } from "@/lib/browser/haptics";
import { sounds } from "@/lib/browser/sounds";
import { uploadImageToImgBB } from "@/features/media/lib/upload";
import { cn, formatTimeAgo, getAvatarUrl, stripMarkdown } from "@/lib/utils";

export interface FastComment {
  id: string;
  postId: string;
  authorId?: string | null;
  pseudonym?: string | null;
  parentId?: string | null;
  replyToUserId?: string | null;
  imageUrl?: string | null;
  body: string;
  isAnonymous: boolean;
  status: string;
  isPinned?: boolean;
  likesCount?: number;
  repliesCount?: number;
  hasLiked?: boolean;
  createdAt: string | Date;
  replyToUser?: {
    id: string;
    username: string;
    displayName: string;
  } | null;
  author?: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl?: string | null;
    points?: number | null;
  } | null;
}

interface FastCommentsModalProps {
  post: FeedPost;
  isOpen: boolean;
  onClose: () => void;
  /** Called with +1 / -1 as comments are added or removed, so the parent keeps one count. */
  onCommentCountDelta?: (delta: number) => void;
}

export function FastCommentsModal({ post, isOpen, onClose, onCommentCountDelta }: FastCommentsModalProps) {
  const { profile } = useProfile();
  const [mounted, setMounted] = useState(false);
  // iOS keeps the layout viewport under the keyboard; lift the sheet by its height.
  const keyboardInset = useKeyboardInset(isOpen);
  // Comments added or removed while this drawer is mounted. The shown total is
  // the post's server count plus this, never the length of the loaded page.
  const [countDelta, setCountDelta] = useState(0);
  function applyCountDelta(delta: number) {
    setCountDelta((d) => d + delta);
    onCommentCountDelta?.(delta);
  }

  const [commentText, setCommentText] = useState("");
  const commentTextRef = useRef("");
  useEffect(() => {
    commentTextRef.current = commentText;
  }, [commentText]);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [likedComments, setLikedComments] = useState<Record<string, boolean>>({});
  const [sortMode, setSortMode] = useState<"best" | "latest">("best");
  const [mentionTrigger, setMentionTrigger] = useState<TriggerContext | null>(null);
  const [replyingTo, setReplyingTo] = useState<{ id: string; handle: string; displayName: string } | null>(null);

  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // SSR portal mount flag
  useEffect(() => {
    setMounted(true);
  }, []);

  // Lock background body scroll to prevent feed jitter and flicker
  useEffect(() => {
    if (!isOpen) return;
    const originalPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;

    const unlock = lockBodyScroll();
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    return () => {
      unlock();
      document.body.style.paddingRight = originalPaddingRight;
    };
  }, [isOpen]);

  const [expandedReplies, setExpandedReplies] = useState<Record<string, boolean>>({});

  function toggleExpandReplies(commentId: string) {
    setExpandedReplies((prev) => ({
      ...prev,
      [commentId]: !prev[commentId],
    }));
  }

  // Initialize liked comments from localStorage & sync from server data
  useEffect(() => {
    try {
      const stored = localStorage.getItem("campusloop_liked_comments");
      if (stored) {
        setLikedComments(JSON.parse(stored));
      }
    } catch {}
  }, []);

  const {
    data: comments,
    error: commentsError,
    mutate,
    isLoading,
  } = useSWR<FastComment[]>(isOpen ? `/api/posts/${post.id}/comments` : null, fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 6000,
    keepPreviousData: true,
  });

  useEffect(() => {
    if (comments && comments.length > 0) {
      setLikedComments((prev) => {
        const next = { ...prev };
        for (const c of comments) {
          if (typeof c.hasLiked === "boolean") {
            next[c.id] = c.hasLiked;
          }
        }
        return next;
      });
    }
  }, [comments]);

  const scrollToBottom = () => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({
        top: scrollContainerRef.current.scrollHeight,
        behavior: "smooth",
      });
    }
  };

  function handleComposerFocus() {
    setTimeout(scrollToBottom, 250);
  }

  async function handleUploadCommentFiles(files: File[]) {
    const validImageFiles = files.filter((f) => f.type.startsWith("image/"));
    if (validImageFiles.length === 0) return;

    setIsUploadingImage(true);
    try {
      toast.loading("Uploading photo…", { id: "comment-img" });
      const uploaded = await uploadImageToImgBB(validImageFiles[0]);
      const imgMarkdown = `\n![Image](${uploaded.displayUrl || uploaded.url})`;
      setCommentText((prev) => `${prev.trim()}${imgMarkdown}`);
      toast.success("Photo added", { id: "comment-img" });
      setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 50);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't upload the photo. Try a smaller one.", {
        id: "comment-img",
      });
    } finally {
      setIsUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const clipboardData = e.clipboardData;
    if (!clipboardData) return;

    const files = Array.from(clipboardData.files || []);
    const directImageFiles = files.filter((f) => f.type.startsWith("image/"));
    if (directImageFiles.length > 0) {
      e.preventDefault();
      handleUploadCommentFiles(directImageFiles);
      return;
    }

    const items = Array.from(clipboardData.items || []);
    const itemImageFiles = items
      .filter((item) => item.type.startsWith("image/"))
      .map((item) => item.getAsFile())
      .filter((f): f is File => f !== null);

    if (itemImageFiles.length > 0) {
      e.preventDefault();
      handleUploadCommentFiles(itemImageFiles);
      return;
    }

    const html = clipboardData.getData("text/html");
    if (html) {
      const imgRegex = new RegExp("<" + 'img[^>]+src="([^">]+)"', "i");
      const match = html.match(imgRegex);
      if (match && match[1] && /^https?:\/\//i.test(match[1])) {
        const imgSrc = match[1];
        if (
          /\.(png|jpe?g|gif|webp)(\?.*)?$/i.test(imgSrc) ||
          imgSrc.includes("giphy.com") ||
          imgSrc.includes("tenor.com")
        ) {
          e.preventDefault();
          const imgMarkdown = `\n![Image](${imgSrc})`;
          setCommentText((prev) => `${prev.trim()}${imgMarkdown}`);
          toast.success("Media attached");
          setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 50);
        }
      }
    }
  }

  function handleInputChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const val = e.target.value;
    setCommentText(val);
    const cursor = e.target.selectionStart ?? val.length;
    setMentionTrigger(detectMentionTrigger(val, cursor));
  }

  function handleSelectSuggestion(replacement: string, trigger: TriggerContext) {
    const before = commentText.slice(0, trigger.startIndex);
    const after = commentText.slice(trigger.endIndex);
    const newText = `${before}${replacement}${after}`;
    setCommentText(newText);
    setMentionTrigger(null);
    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus({ preventScroll: true });
        const newPos = before.length + replacement.length;
        inputRef.current.setSelectionRange(newPos, newPos);
      }
    }, 0);
  }

  // Keyboard navigation & escape listener without forced layout scroll jump
  // A half-typed comment stays, so closing the sheet by accident loses nothing.
  useEffect(() => {
    if (!isOpen) return;
    const finePointer = typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches;
    let focusTimer: NodeJS.Timeout | undefined;
    if (finePointer) {
      focusTimer = setTimeout(() => {
        inputRef.current?.focus({ preventScroll: true });
      }, 150);
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleEscape);
    return () => {
      if (focusTimer) clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen, onClose]);

  const handleToggleLike = async (commentId: string) => {
    sounds.tap();
    haptics.light();
    const currentlyLiked = Boolean(likedComments[commentId]);
    const nextLiked = !currentlyLiked;

    setLikedComments((prev) => {
      const next = { ...prev, [commentId]: nextLiked };
      try {
        localStorage.setItem("campusloop_liked_comments", JSON.stringify(next));
      } catch {}
      return next;
    });

    try {
      const res = await voteComment(post.id, commentId);
      if (res) {
        setLikedComments((prev) => ({ ...prev, [commentId]: res.hasLiked }));
        trackVote("comment", { item_id: commentId, direction: res.hasLiked ? "up" : "remove" });
        mutate();
      }
    } catch {
      setLikedComments((prev) => ({ ...prev, [commentId]: currentlyLiked }));
      // Signed out, the sign-in sheet already says why.
      if (profile) toast.error("Couldn't like the comment. Try again.");
    }
  };

  function handleStartReply(c: FastComment, handle: string, displayName: string) {
    sounds.tap();
    haptics.light();
    setReplyingTo({ id: c.id, handle, displayName });
    inputRef.current?.focus();
  }

  const handleSendComment = async () => {
    const text = commentText.trim();
    if (!text || isSubmitting) return;

    const currentReplyingTo = replyingTo;
    const parentComment = (comments || []).find((c) => c.id === currentReplyingTo?.id);
    const replyToUserId = parentComment?.authorId || undefined;

    const tempId = `temp-${Date.now()}`;
    const optimisticComment: FastComment = {
      id: tempId,
      postId: post.id,
      parentId: currentReplyingTo?.id || null,
      replyToUserId: replyToUserId || null,
      authorId: isAnonymous ? null : profile?.id || null,
      pseudonym: isAnonymous ? "anon_student" : null,
      body: text,
      isAnonymous,
      status: "PUBLISHED",
      isPinned: false,
      likesCount: 0,
      repliesCount: 0,
      hasLiked: false,
      createdAt: new Date().toISOString(),
      author: isAnonymous
        ? null
        : {
            id: profile?.id || "",
            username: profile?.username || "you",
            displayName: profile?.displayName || "You",
            avatarUrl: profile?.avatarUrl || null,
            points: profile?.points || profile?.loopPoints || 0,
          },
    };

    const currentList = comments || [];
    const updatedList = [...currentList, optimisticComment];

    sounds.send();
    haptics.success();
    mutate(updatedList, false);
    setCommentText("");
    setReplyingTo(null);
    setIsSubmitting(true);
    applyCountDelta(1);
    setTimeout(scrollToBottom, 60);

    try {
      const res = await fetch(`/api/posts/${post.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          body: text,
          isAnonymous,
          parentId: currentReplyingTo?.id || undefined,
          replyToUserId,
        }),
      });

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || "Couldn't post your comment. Try again.");
      }
      const created = (await res.json().catch(() => ({}))) as { status?: string };
      trackCommentCreate("post", { item_id: post.id, anonymous: isAnonymous });
      if (created.status && created.status !== "PUBLISHED") {
        // Held for review: it is not public yet, so it does not count.
        applyCountDelta(-1);
        toast.info("Your comment is waiting for a quick review before it shows.");
      }

      await mutate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't post your comment. Try again.");
      mutate(currentList, false);
      applyCountDelta(-1);
      // Give the words back, unless something new was typed meanwhile.
      if (!commentTextRef.current) {
        setCommentText(text);
        setReplyingTo((current) => current ?? currentReplyingTo);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const isStaff = profile?.role === "ADMIN" || profile?.role === "MODERATOR";

  async function handleDeleteComment(comment: FastComment) {
    if (comment.id.startsWith("temp-")) return;
    const previous = comments || [];
    mutate(
      previous.filter((c) => c.id !== comment.id),
      false
    );
    applyCountDelta(-1);
    try {
      const res = await fetch(`/api/posts/${post.id}/comments/${comment.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Couldn't delete the comment. Try again.");
      }
      toast.success("Comment deleted");
      await mutate();
    } catch (err) {
      mutate(previous, false);
      applyCountDelta(1);
      toast.error(err instanceof Error ? err.message : "Couldn't delete the comment. Try again.");
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter while a Hindi or other IME word is still open only accepts that word.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSendComment();
    }
  };

  const authorHandle = hidesAuthor(post) ? post.pseudonym || "anonymous" : post.author?.username || "student";

  // Clean, markdown-free caption snippet for the minimal context bar
  const cleanSnippet = useMemo(() => {
    if (!post.body) return null;
    // stripMarkdown drops images, **bold** and list markers; URLs add nothing here.
    const clean = stripMarkdown(post.body)
      .replace(/https?:\/\/[^\s]+/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    return clean.length > 0 ? clean : null;
  }, [post.body]);

  const postAuthorId = post.authorId;

  // Group comments into root comments and nested replies (2-level flat tree)
  const { rootComments, repliesMap } = useMemo(() => {
    const list = comments || [];
    const commentMap = new Map<string, FastComment>();
    for (const c of list) commentMap.set(c.id, c);

    function findRootId(startId: string): string {
      let curr = startId;
      const visited = new Set<string>();
      while (curr && !visited.has(curr)) {
        visited.add(curr);
        const p = commentMap.get(curr);
        if (!p || !p.parentId) return curr;
        curr = p.parentId;
      }
      return startId;
    }

    const roots: FastComment[] = [];
    const replies = new Map<string, FastComment[]>();

    for (const c of list) {
      // A reply whose thread root is not loaded would vanish; show it at the top level instead.
      if (c.parentId && commentMap.has(findRootId(c.parentId))) {
        const rootId = findRootId(c.parentId);
        const existing = replies.get(rootId) || [];
        existing.push(c);
        replies.set(rootId, existing);
      } else {
        roots.push(c);
      }
    }

    if (sortMode === "latest") {
      roots.sort((a, b) => {
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    } else {
      // "best": pinned first, OP boost, durable likes, points
      roots.sort((a, b) => {
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;

        const isOpA = Boolean(postAuthorId && a.authorId === postAuthorId);
        const isOpB = Boolean(postAuthorId && b.authorId === postAuthorId);
        const scoreA =
          (isOpA ? 1000 : 0) + (a.likesCount || 0) * 10 + ((a.author?.points || 0) >= 150 ? 50 : 0);
        const scoreB =
          (isOpB ? 1000 : 0) + (b.likesCount || 0) * 10 + ((b.author?.points || 0) >= 150 ? 50 : 0);

        if (scoreB !== scoreA) return scoreB - scoreA;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    }

    return { rootComments: roots, repliesMap: replies };
  }, [comments, sortMode, postAuthorId]);

  const displayCount = Math.max(0, (post.commentsCount ?? 0) + countDelta);
  // A post with no comments opens a short sheet instead of a tall empty one.
  const expectEmpty = displayCount === 0 && rootComments.length === 0;
  const canSend = Boolean(commentText.trim()) && !isSubmitting;

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-(--z-modal) flex items-end sm:items-center justify-center overflow-hidden">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 bg-overlay"
            onClick={onClose}
          />

          {/* Bottom sheet on phones, centred dialog from sm up */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="fast-comments-title"
            style={
              keyboardInset > 0
                ? { marginBottom: keyboardInset, maxHeight: `calc(100dvh - ${keyboardInset}px - 0.5rem)` }
                : undefined
            }
            className={cn(
              "relative z-10 flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-xl bg-surface-raised text-fg shadow-lg sm:max-w-lg sm:rounded-xl",
              expectEmpty ? "h-auto" : "h-[84dvh] sm:h-[580px]"
            )}
            onClick={(e: React.MouseEvent) => e.stopPropagation()}
          >
            {/* ─── Header ─── */}
            <div className="shrink-0 border-b border-border">
              <div className="flex justify-center pt-2 sm:hidden" aria-hidden>
                <div className="h-1 w-9 rounded-full bg-border-strong" />
              </div>
              <div className="flex items-center gap-2 pl-4 pr-2 pt-1.5 pb-2.5 sm:pt-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-1.5">
                    <h2 id="fast-comments-title" className="text-lg text-fg">
                      Comments
                    </h2>
                    <span className="text-sm font-medium text-fg-subtle tabular-nums">{displayCount}</span>
                  </div>
                  {cleanSnippet && (
                    <p className="truncate text-xs text-fg-subtle">
                      <span className="font-medium text-fg-muted">@{authorHandle}</span> · {cleanSnippet}
                    </p>
                  )}
                </div>

                <SegmentedControl
                  size="sm"
                  aria-label="Sort comments"
                  value={sortMode}
                  onChange={setSortMode}
                  options={[
                    { value: "best", label: "Top" },
                    { value: "latest", label: "Newest" },
                  ]}
                />

                <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close comments" className="text-fg-muted">
                  <X className="size-5" aria-hidden />
                </Button>
              </div>
            </div>

            {/* ─── Thread ─── */}
            <div
              ref={scrollContainerRef}
              className={cn(
                "min-h-0 overflow-y-auto overscroll-contain px-4 scroll-smooth",
                expectEmpty ? "flex-initial" : "flex-1 py-3"
              )}
            >
              {isLoading && (!comments || comments.length === 0) && !expectEmpty ? (
                <div className="space-y-5 pt-1" aria-hidden>
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="flex gap-3 animate-pulse">
                      <div className="size-9 rounded-full bg-surface-muted shrink-0" />
                      <div className="flex-1 space-y-2 pt-1">
                        <div className="h-3 w-28 rounded-full bg-surface-muted" />
                        <div className="h-3 w-4/5 rounded-full bg-surface-muted" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : rootComments.length === 0 ? (
                <EmptyState
                  size="compact"
                  icon={MessageCircle}
                  title={commentsError ? "Couldn't load the comments" : "No comments yet"}
                  description={commentsError ? "Check your internet, then try again." : "Be the first to say something."}
                  action={commentsError && <Button size="sm" onClick={() => void mutate()}>Try again</Button>}
                  className={expectEmpty ? "py-8" : "h-full"}
                />
              ) : (
                <ul className="space-y-5">
                  {rootComments.map((rootComment) => {
                    const childReplies = repliesMap.get(rootComment.id) || [];
                    const isExpanded = Boolean(expandedReplies[rootComment.id]);
                    const visibleReplies =
                      isExpanded || childReplies.length <= 1 ? childReplies : childReplies.slice(0, 1);
                    const remainingCount = childReplies.length - visibleReplies.length;

                    return (
                      <li key={rootComment.id}>
                        <CommentRowItem
                          comment={rootComment}
                          onReply={handleStartReply}
                          onToggleLike={handleToggleLike}
                          isLiked={Boolean(likedComments[rootComment.id])}
                          currentUserId={profile?.id}
                          postAuthorId={post.authorId}
                          onClose={onClose}
                          canDelete={isStaff || Boolean(profile?.id && rootComment.authorId === profile.id)}
                          onDelete={handleDeleteComment}
                        />

                        {/* Replies hang off a thin thread line under the parent's avatar */}
                        {visibleReplies.length > 0 && (
                          <div className="mt-3 ml-4.5 space-y-3 border-l border-border pl-4">
                            {visibleReplies.map((reply) => (
                              <CommentRowItem
                                key={reply.id}
                                comment={reply}
                                isReply
                                onReply={handleStartReply}
                                onToggleLike={handleToggleLike}
                                isLiked={Boolean(likedComments[reply.id])}
                                currentUserId={profile?.id}
                                postAuthorId={post.authorId}
                                onClose={onClose}
                                canDelete={isStaff || Boolean(profile?.id && reply.authorId === profile.id)}
                                onDelete={handleDeleteComment}
                              />
                            ))}

                            {remainingCount > 0 && (
                              <button
                                type="button"
                                onClick={() => toggleExpandReplies(rootComment.id)}
                                className="relative -ml-2 inline-flex h-8 cursor-pointer items-center rounded-full px-2 text-xs font-semibold text-brand-text transition-ui hover:bg-surface-muted after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-['']"
                              >
                                View {remainingCount} more {remainingCount === 1 ? "reply" : "replies"}
                              </button>
                            )}

                            {isExpanded && childReplies.length > 1 && (
                              <button
                                type="button"
                                onClick={() => toggleExpandReplies(rootComment.id)}
                                className="relative -ml-2 inline-flex h-8 cursor-pointer items-center rounded-full px-2 text-xs font-semibold text-fg-muted transition-ui hover:bg-surface-muted hover:text-fg after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-['']"
                              >
                                Hide replies
                              </button>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* ─── Composer (pinned above the keyboard) ─── */}
            <div className="shrink-0 border-t border-border bg-surface-raised px-3 pt-2 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
              {!profile ? (
                <div className="flex items-center justify-between gap-3 rounded-lg bg-surface-muted p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-fg">Sign in to comment</p>
                    <p className="text-xs text-fg-muted">Sign in to reply and like.</p>
                  </div>
                  <Link
                    href={`/sign-in?returnTo=${typeof window !== "undefined" ? encodeURIComponent(window.location.pathname) : ""}`}
                    className={buttonVariants({ size: "sm", className: "shrink-0" })}
                  >
                    Sign in
                  </Link>
                </div>
              ) : (
                // DOM order (reply banner, field, photo, audience, send) is the focus order;
                // the grid lays the audience pill over the right end of the first row.
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5">
                  <div className="col-start-1 row-start-1 flex min-h-8 min-w-0 items-center gap-1.5 pl-1 pr-10 text-xs text-fg-muted">
                    {replyingTo ? (
                      <>
                        <Reply className="size-3.5 shrink-0 text-brand-text" aria-hidden />
                        <span className="truncate">
                          Replying to <strong className="font-semibold text-fg">@{replyingTo.handle}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => setReplyingTo(null)}
                          aria-label="Stop replying"
                          className="relative flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-fg-subtle transition-ui hover:bg-surface-muted hover:text-fg after:absolute after:-inset-2.5 after:content-['']"
                        >
                          <X className="size-3.5" aria-hidden />
                        </button>
                      </>
                    ) : (
                      <span className="truncate">
                        {isAnonymous ? (
                          "Your name stays hidden"
                        ) : (
                          <>
                            Commenting as{" "}
                            <span className="font-medium text-fg">{profile.displayName || "you"}</span>
                          </>
                        )}
                      </span>
                    )}
                  </div>

                  <div className="relative col-start-1 row-start-2 flex min-w-0 items-end rounded-lg bg-surface-muted pl-4 pr-1 transition-ui focus-within:bg-surface focus-within:ring-1 focus-within:ring-border-strong">
                    <MentionSuggestions
                      trigger={mentionTrigger}
                      onSelect={handleSelectSuggestion}
                      onClose={() => setMentionTrigger(null)}
                      className="bottom-full mb-2 left-0"
                    />
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="hidden"
                      onChange={(e) => {
                        const files = Array.from(e.target.files || []);
                        if (files.length > 0) handleUploadCommentFiles(files);
                      }}
                    />
                    <textarea
                      ref={inputRef}
                      rows={1}
                      aria-label={replyingTo ? `Reply to @${replyingTo.handle}` : "Write a comment"}
                      placeholder={
                        replyingTo
                          ? `Reply to @${replyingTo.handle}…`
                          : isAnonymous
                            ? "Comment anonymously…"
                            : "Add a comment…"
                      }
                      value={commentText}
                      onChange={handleInputChange}
                      onKeyDown={handleKeyDown}
                      onPaste={handlePaste}
                      onFocus={handleComposerFocus}
                      enterKeyHint="send"
                      className="field-sizing-content max-h-32 min-h-11 min-w-0 flex-1 resize-none bg-transparent py-2.5 text-base leading-6 text-fg placeholder:text-fg-subtle outline-none sm:text-sm"
                      maxLength={MAX_COMMENT_CHARS}
                    />

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploadingImage}
                      className="relative mb-1 flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-fg-muted transition-ui hover:bg-surface-sunken hover:text-fg disabled:opacity-50 after:absolute after:-inset-1 after:content-['']"
                      title="Attach photo"
                      aria-label="Attach photo"
                    >
                      {isUploadingImage ? (
                        <Loader2 className="size-4.5 animate-spin text-brand-text" aria-hidden />
                      ) : (
                        <ImageIcon className="size-4.5" aria-hidden />
                      )}
                    </button>
                  </div>

                  <CommentAudienceToggle
                    anonymous={isAnonymous}
                    className="col-span-2 col-start-1 row-start-1 justify-self-end"
                    onToggle={() => {
                      haptics.light();
                      const next = !isAnonymous;
                      setIsAnonymous(next);
                      toast.info(next ? "Commenting anonymously" : "Commenting publicly");
                    }}
                  />

                  <CommentSendButton
                    ready={canSend}
                    busy={isSubmitting}
                    onClick={handleSendComment}
                    className="col-start-2 row-start-2 self-end justify-self-end"
                  />
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}

// ─────────────────────────────────────────────────────────────
// Single Comment Row Component
// ─────────────────────────────────────────────────────────────

/** Compact action in a comment row: 32px to the eye, 44px to the thumb. */
const ReportDialog = dynamic(() => import("@/features/moderation/components/report-dialog").then((m) => m.ReportDialog), {
  ssr: false,
});

const ROW_ACTION =
  "relative inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2 text-xs font-medium text-fg-muted transition-ui hover:bg-surface-muted hover:text-fg after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] outline-none focus-visible:ring-2 focus-visible:ring-ring";

function CommentRowItem({
  comment,
  isReply = false,
  onReply,
  onToggleLike,
  isLiked,
  currentUserId,
  postAuthorId,
  onClose,
  canDelete = false,
  onDelete,
}: {
  comment: FastComment;
  isReply?: boolean;
  onReply: (c: FastComment, handle: string, displayName: string) => void;
  onToggleLike: (id: string) => void;
  isLiked: boolean;
  currentUserId?: string | null;
  postAuthorId?: string | null;
  onClose: () => void;
  canDelete?: boolean;
  onDelete?: (c: FastComment) => void;
}) {
  // Two taps to delete: the first arms the button for a few seconds.
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [reporting, setReporting] = useState(false);
  useEffect(() => {
    if (!confirmingDelete) return;
    const t = setTimeout(() => setConfirmingDelete(false), 3500);
    return () => clearTimeout(t);
  }, [confirmingDelete]);
  const isAnon = comment.isAnonymous;
  const cDisplayName = isAnon ? "Anonymous Student" : comment.author?.displayName || "Student";
  const cHandle = isAnon ? comment.pseudonym || "anonymous" : comment.author?.username || "student";
  const cAvatar = isAnon
    ? ""
    : getAvatarUrl(comment.author?.avatarUrl, comment.author?.username ?? "student");
  const isCurrentUser = currentUserId && comment.authorId === currentUserId;
  const isOP = postAuthorId && comment.authorId === postAuthorId;
  const avatarSize = isReply ? "size-7" : "size-9";

  const base = comment.likesCount || 0;
  const likeCount = base + (isLiked && !comment.hasLiked ? 1 : !isLiked && comment.hasLiked ? -1 : 0);

  return (
    <div className="group flex items-start gap-3">
      {isAnon ? (
        <div
          className={cn(
            "flex shrink-0 items-center justify-center rounded-full bg-surface-muted text-fg-muted",
            avatarSize
          )}
        >
          <VenetianMask className={isReply ? "size-3.5" : "size-4"} aria-hidden />
        </div>
      ) : (
        <Link href={`/@${cHandle}`} onClick={onClose} className="shrink-0">
          <Avatar className={cn("rounded-full transition-opacity hover:opacity-90", avatarSize)}>
            <AvatarImage src={cAvatar} />
            <AvatarFallback className="bg-surface-muted text-xs font-semibold text-fg-muted">
              {cDisplayName[0] || "U"}
            </AvatarFallback>
          </Avatar>
        </Link>
      )}

      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5 text-xs text-fg-subtle">
          {isAnon ? (
            <span className="truncate text-sm font-semibold text-fg">{cDisplayName}</span>
          ) : (
            <Link
              href={`/@${cHandle}`}
              onClick={onClose}
              className="-my-3 truncate py-3 text-sm font-semibold text-fg hover:underline"
            >
              {cDisplayName}
            </Link>
          )}
          {!isAnon && <AiBadge user={comment.author} size="xs" />}

          {isCurrentUser && (
            <span className="shrink-0 rounded-full bg-surface-muted px-1.5 py-px text-xs font-medium text-fg-muted">
              You
            </span>
          )}
          {isOP && !isCurrentUser && (
            <span className="shrink-0 rounded-full bg-brand-subtle px-1.5 py-px text-xs font-medium text-brand-text">
              Author
            </span>
          )}

          <span aria-hidden className="shrink-0">
            ·
          </span>
          <Link
            href={`/post/${comment.postId}/comment/${comment.id}`}
            className="-my-3 shrink-0 whitespace-nowrap py-3 tabular-nums hover:underline"
            title="Open this comment"
          >
            {formatTimeAgo(comment.createdAt)}
          </Link>

          {comment.isPinned && !isReply && (
            <span className="ml-auto inline-flex shrink-0 items-center gap-1 font-medium text-fg-muted">
              <Pin className="size-3 rotate-45" aria-hidden />
              Pinned
            </span>
          )}
        </div>

        {comment.replyToUser && (
          <p className="mt-0.5 text-xs text-fg-subtle">
            Replying to <span className="font-medium text-brand-text">@{comment.replyToUser.username}</span>
          </p>
        )}

        {/* Embeds off so profile and post cards don't inflate inside comments */}
        <div className="mt-0.5 text-sm leading-relaxed text-fg break-words select-text">
          <RichText content={comment.body} disableEmbeds={true} />
        </div>

        {comment.imageUrl && (
          <div className="mt-2 max-w-60 overflow-hidden rounded-md border border-border">
            <img src={comment.imageUrl} alt="Attachment" className="max-h-48 w-full object-cover" loading="lazy" />
          </div>
        )}

        <div className="mt-1 -ml-2 flex items-center gap-1">
          <button
            type="button"
            onClick={() => onToggleLike(comment.id)}
            aria-label={isLiked ? "Unlike comment" : "Like comment"}
            aria-pressed={isLiked}
            className={cn(ROW_ACTION, isLiked && "text-danger hover:text-danger")}
          >
            <Heart
              className={cn("size-4 transition-transform active:scale-125", isLiked && "fill-danger")}
              aria-hidden
            />
            {likeCount > 0 && <span className="tabular-nums">{likeCount}</span>}
          </button>

          {!isReply && (
            <button type="button" onClick={() => onReply(comment, cHandle, cDisplayName)} className={ROW_ACTION}>
              Reply
            </button>
          )}

          {canDelete && onDelete && !comment.id.startsWith("temp-") && (
            <button
              type="button"
              onClick={() => {
                if (confirmingDelete) {
                  setConfirmingDelete(false);
                  onDelete(comment);
                } else {
                  setConfirmingDelete(true);
                }
              }}
              aria-label={confirmingDelete ? "Tap again to delete this comment" : "Delete comment"}
              className={cn(
                ROW_ACTION,
                confirmingDelete ? "font-semibold text-danger hover:text-danger" : "hover:text-danger"
              )}
            >
              {confirmingDelete ? "Tap again to delete" : "Delete"}
            </button>
          )}

          {currentUserId && !isCurrentUser && !comment.id.startsWith("temp-") && (
            <button
              type="button"
              onClick={() => setReporting(true)}
              aria-label="Report comment"
              className={cn(ROW_ACTION, "hover:text-danger")}
            >
              Report
            </button>
          )}
        </div>
        {reporting && (
          <ReportDialog
            postId={comment.postId}
            commentId={comment.id}
            isOpen
            onClose={() => setReporting(false)}
          />
        )}
      </div>
    </div>
  );
}
