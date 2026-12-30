"use client";

import { Bookmark, ChevronLeft, ChevronRight, Heart, Loader2, Send, Share2, Trash2, X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { decodeStoryText, splitStoryClasses } from "@/features/stories/lib/story-format";
import { StoryHighlightDialog } from "@/features/stories/components/story-highlight-dialog";
import { markStorySeen } from "@/features/stories/lib/story-seen";
import { StoryStickerStack } from "@/features/stories/components/story-stickers";
import { Avatar, AvatarFallback, AvatarImage } from "@/ui/avatar";
import { ConfirmDialog } from "@/ui/confirm-dialog";
import { StoryProgress } from "@/ui/stickers";
import { trackChatSend, trackShare } from "@/lib/browser/ga4";
import { haptics } from "@/lib/browser/haptics";
import { SITE_URL } from "@/lib/seo";
import { sounds } from "@/lib/browser/sounds";
import { cn, initialOf } from "@/lib/utils";

// Only the author opens it, so nobody else downloads it.
const StoryLikersDialog = dynamic(
  () => import("@/features/stories/components/story-likers-dialog").then((m) => m.StoryLikersDialog),
  { ssr: false }
);

interface StoryViewerClientProps {
  story: {
    id: string;
    mediaUrl: string | null;
    text: string | null;
    backgroundColor: string | null;
    createdAt: string;
    expiresAt: string;
    author: {
      id: string;
      displayName: string;
      username: string;
      avatarUrl: string | null;
      institution?: { name: string } | null;
    };
  };
  currentUserId: string;
  prevStoryId?: string | null;
  nextStoryId?: string | null;
  initialLiked?: boolean;
  initialLikesCount?: number;
}

const STORY_MS = 7000;

const glassless =
  "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-black/45 text-white transition-ui hover:bg-black/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white";

/** One dark translucent bar holds the reply field and the actions, so they read as a single control. */
const actionBar =
  "flex w-full min-w-0 items-center gap-1 rounded-full border border-white/25 bg-black/55 p-1 shadow-lg";

/** A borderless round button that sits inside the action bar. */
const barButton =
  "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-white transition-ui hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white";

const noopSubscribe = () => () => {};

/** False on the server and during hydration, true once the viewer can portal into `document.body`. */
function useMounted() {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );
}

function timeAgo(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  return `${Math.round(mins / 60)}h`;
}

export function StoryViewerClient({
  story,
  prevStoryId,
  nextStoryId,
  currentUserId,
  initialLiked = false,
  initialLikesCount = 0,
}: StoryViewerClientProps) {
  const router = useRouter();
  const mounted = useMounted();
  const isOwner = story.author.id === currentUserId;

  const [liked, setLiked] = useState(initialLiked);
  const [likesCount, setLikesCount] = useState(initialLikesCount);
  const [showHeart, setShowHeart] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [isReplying, setIsReplying] = useState(false);
  const [isHeld, setIsHeld] = useState(false);
  const [showHighlightDialog, setShowHighlightDialog] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showLikers, setShowLikers] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [posted, setPosted] = useState("");

  const touchStart = useRef<{ x: number; y: number; t: number } | null>(null);
  const mouseDownAt = useRef(0);
  const lastTouchAt = useRef(0);
  // A hold (to pause) or a swipe should not also count as a tap on a tap zone.
  const suppressTap = useRef(false);

  const { background, text: textClasses } = splitStoryClasses(story.backgroundColor);
  const { stickers, body } = decodeStoryText(story.text);
  const dialogOpen = showHighlightDialog || showDeleteConfirm || showLikers;
  const paused = isHeld || replyText.trim().length > 0 || dialogOpen;

  useEffect(() => setPosted(timeAgo(story.createdAt)), [story.createdAt]);
  useEffect(() => markStorySeen(story.id), [story.id]);

  // Stories replace each other in history, so Back always leaves the viewer.
  const closeViewer = useCallback(() => {
    haptics.light();
    const cameFromApp =
      window.history.length > 1 &&
      (!document.referrer || new URL(document.referrer).origin === window.location.origin);
    if (cameFromApp) router.back();
    else router.replace("/feeds");
  }, [router]);
  const go = useCallback(
    (id: string | null | undefined) => {
      if (!id) return closeViewer();
      haptics.light();
      router.replace(`/story/${id}`);
    },
    [router, closeViewer]
  );
  const navigatePrev = useCallback(() => go(prevStoryId), [go, prevStoryId]);
  const navigateNext = useCallback(() => go(nextStoryId), [go, nextStoryId]);

  // The page behind the viewer must not scroll while it is open.
  useEffect(() => {
    const { overflow } = document.body.style;
    const htmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      document.documentElement.style.overflow = htmlOverflow;
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (replyText.length > 0 || dialogOpen) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, [contenteditable='true']")) return;
      if (e.key === "ArrowLeft") navigatePrev();
      else if (e.key === "ArrowRight") navigateNext();
      else if (e.key === "Escape") closeViewer();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [navigatePrev, navigateNext, closeViewer, replyText, dialogOpen]);

  async function handleDeleteStory() {
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/stories/${story.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Couldn't delete the story. Try again.");
      }
      toast.success("Story deleted");
      setShowDeleteConfirm(false);
      navigateNext();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't delete the story. Try again.");
    } finally {
      setIsDeleting(false);
    }
  }

  function handleTouchStart(e: React.TouchEvent) {
    setIsHeld(true);
    touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  }

  function handleTouchEnd(e: React.TouchEvent) {
    setIsHeld(false);
    const start = touchStart.current;
    touchStart.current = null;
    lastTouchAt.current = Date.now();
    if (!start) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;

    suppressTap.current = !(Date.now() - start.t < 250 && Math.abs(dx) < 15 && Math.abs(dy) < 15);
    if (dy > 80 && Math.abs(dy) > Math.abs(dx)) return closeViewer();
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) return dx < 0 ? navigateNext() : navigatePrev();
  }

  function handleTapZone(direction: "prev" | "next") {
    if (suppressTap.current) {
      suppressTap.current = false;
      return;
    }
    if (direction === "prev") navigatePrev();
    else navigateNext();
  }

  async function handleLike() {
    const nextLiked = !liked;
    const prevCount = likesCount;
    setLiked(nextLiked);
    setLikesCount(nextLiked ? prevCount + 1 : Math.max(0, prevCount - 1));

    if (nextLiked) {
      sounds.pop();
      haptics.heartbeat();
      setShowHeart(true);
      setTimeout(() => setShowHeart(false), 700);
    } else {
      haptics.light();
    }

    try {
      const res = await fetch(`/api/stories/${story.id}/like`, { method: "POST" });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { liked?: boolean; likesCount: number };
      if (typeof data.liked === "boolean") {
        setLiked(data.liked);
        setLikesCount(data.likesCount);
      }
    } catch {
      setLiked(!nextLiked);
      setLikesCount(prevCount);
      toast.error("Couldn't save your like. Check your connection.");
    }
  }

  async function handleShare() {
    const url = `${SITE_URL}/story/${story.id}`;
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title: `${story.author.displayName}'s story`, url });
        trackShare("native", "story", story.id);
        return;
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      trackShare("copy_link", "story", story.id);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy the link.");
    }
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!replyText.trim() || isReplying) return;

    sounds.send();
    haptics.success();
    setIsReplying(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientId: story.author.id,
          content: `Replied to your story: "${replyText.trim()}"`,
        }),
      });
      if (!res.ok) throw new Error();
      trackChatSend({ scope: "dm", content_type: "story_reply" });
      toast.success(`Sent to @${story.author.username}`);
      setReplyText("");
    } catch {
      toast.error("Couldn't send your reply. Try again, or message them from Chat.");
    } finally {
      setIsReplying(false);
    }
  }

  // Until the client can portal, hold the screen black so the shell never flashes through.
  if (!mounted) {
    return <div aria-hidden className="fixed inset-0 z-(--z-modal) bg-black" />;
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Story by ${story.author.displayName}`}
      className="dark fixed inset-0 z-(--z-modal) flex h-dvh touch-manipulation select-none items-center justify-center bg-black md:p-4"
    >
      <button
        type="button"
        onClick={navigatePrev}
        className={cn(glassless, "mr-4 hidden md:flex")}
        aria-label={prevStoryId ? "Previous story" : "Back to feed"}
      >
        <ChevronLeft className="size-6" aria-hidden />
      </button>

      <article
        aria-label={`Story by ${story.author.displayName}`}
        className={cn(
          "relative flex h-full w-full flex-col justify-between overflow-hidden text-white md:h-[min(92dvh,844px)] md:w-[min(430px,100vw)] md:rounded-xl",
          story.mediaUrl ? "bg-black" : background
        )}
        onMouseDown={() => {
          // Phones fire mouse events after touch ones; the touch handlers already ran.
          if (Date.now() - lastTouchAt.current < 1000) return;
          mouseDownAt.current = Date.now();
          setIsHeld(true);
        }}
        onMouseUp={() => {
          if (Date.now() - lastTouchAt.current < 1000) return;
          if (mouseDownAt.current) suppressTap.current = Date.now() - mouseDownAt.current >= 250;
          setIsHeld(false);
        }}
        onMouseLeave={() => setIsHeld(false)}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onDoubleClick={handleLike}
      >
        {story.mediaUrl && (
          <img
            src={story.mediaUrl}
            alt={body ? `Story photo: ${body.slice(0, 80)}` : `Story photo from ${story.author.displayName}`}
            className="absolute inset-0 z-0 h-full w-full object-cover"
          />
        )}

        {/* Tap zones: left third goes back, the rest goes forward. Content and controls sit above. */}
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={() => handleTapZone("prev")}
          className="absolute inset-y-0 left-0 z-10 w-[35%] cursor-pointer focus:outline-none"
        />
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={() => handleTapZone("next")}
          className="absolute inset-y-0 right-0 z-10 w-[65%] cursor-pointer focus:outline-none"
        />

        {showHeart && (
          <div
            className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center"
            aria-hidden
          >
            <Heart className="sticker-pop size-28 fill-danger text-danger" />
          </div>
        )}

        {/* Progress + author */}
        <header
          className={cn(
            "relative z-20 flex w-full flex-col gap-2.5 px-3 pt-[max(0.75rem,calc(env(safe-area-inset-top)+0.5rem))] pb-3",
            story.mediaUrl && "bg-linear-to-b from-black/60 to-transparent"
          )}
        >
          <StoryProgress
            key={story.id}
            count={1}
            current={0}
            duration={STORY_MS}
            paused={paused}
            onComplete={navigateNext}
            tone="onField"
          />

          <div className="flex w-full items-center justify-between gap-2">
            <Link
              href={`/@${story.author.username}`}
              className="flex min-w-0 items-center gap-2.5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Avatar className="size-10 shrink-0 ring-2 ring-white/70">
                <AvatarImage src={story.author.avatarUrl || ""} alt="" />
                <AvatarFallback className="bg-sticker text-sm font-semibold text-sticker-fg">
                  {initialOf(story.author.displayName)}
                </AvatarFallback>
              </Avatar>
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-sm font-semibold">
                  {story.author.displayName}
                  {posted && <span className="font-normal text-white/80"> · {posted}</span>}
                </span>
                {story.author.institution && (
                  <span className="block truncate text-xs text-white/80">
                    {story.author.institution.name.split(",")[0]}
                  </span>
                )}
              </span>
            </Link>

            <button type="button" onClick={closeViewer} className={glassless} aria-label="Close story">
              <X className="size-6" aria-hidden />
            </button>
          </div>
        </header>

        {/* Story content */}
        <div className="pointer-events-none relative z-20 flex flex-1 flex-col items-center justify-center gap-4 px-6 py-4">
          <StoryStickerStack stickers={stickers} linkMentions />
          {body && (
            <p
              className={cn(
                "w-full max-w-[22rem] whitespace-pre-wrap break-words leading-tight",
                textClasses || "sticker-caption text-center text-2xl",
                story.mediaUrl && "rounded-lg bg-black/55 px-4 py-3"
              )}
            >
              {body}
            </p>
          )}
        </div>

        {/* Reply / like / share: one dark bar, clear of the system gesture area */}
        <footer
          className={cn(
            "relative z-20 w-full px-3 pt-3 pb-[max(0.75rem,calc(env(safe-area-inset-bottom)+0.5rem))]",
            story.mediaUrl && "bg-linear-to-t from-black/60 to-transparent"
          )}
        >
          <div className={actionBar}>
            {!isOwner ? (
              <form onSubmit={handleSendReply} className="flex min-w-0 flex-1 items-center gap-1">
                <label htmlFor="story-reply" className="sr-only">
                  Reply to {story.author.displayName}
                </label>
                <input
                  id="story-reply"
                  type="text"
                  placeholder={`Reply to ${story.author.displayName.split(" ")[0]}…`}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  maxLength={500}
                  className="h-11 min-w-0 flex-1 rounded-full bg-transparent pl-3 text-base text-white caret-white placeholder:text-white/75 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                />
                {replyText.trim().length > 0 && (
                  <button
                    type="submit"
                    disabled={isReplying}
                    aria-label="Send reply"
                    className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-sticker text-sticker-fg transition-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-70"
                  >
                    {isReplying ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <Send className="size-4" aria-hidden />
                    )}
                  </button>
                )}
              </form>
            ) : (
              <div className="flex min-w-0 flex-1 items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowHighlightDialog(true)}
                  className="inline-flex h-11 min-w-0 cursor-pointer items-center gap-2 rounded-full px-3 text-sm font-semibold text-white transition-ui hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <Bookmark className="size-4 shrink-0" aria-hidden />
                  <span className="truncate">Add to highlight</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(true)}
                  className={barButton}
                  aria-label="Delete story"
                >
                  <Trash2 className="size-5" aria-hidden />
                </button>
              </div>
            )}

            <span aria-hidden className="h-6 w-px shrink-0 bg-white/25" />

            <button
              type="button"
              onClick={handleLike}
              aria-pressed={liked}
              aria-label={liked ? "Unlike story" : "Like story"}
              className={cn(barButton, "w-auto min-w-11 gap-1.5 px-3")}
            >
              <Heart className={cn("size-5", liked && "fill-danger text-danger")} aria-hidden />
              {!isOwner && likesCount > 0 && (
                <span className="text-sm font-semibold tabular-nums">{likesCount}</span>
              )}
            </button>
            {isOwner && likesCount > 0 && (
              <button
                type="button"
                onClick={() => setShowLikers(true)}
                aria-label={`${likesCount} ${likesCount === 1 ? "like" : "likes"}. See who liked your story`}
                className={cn(barButton, "text-sm font-semibold tabular-nums underline underline-offset-4")}
              >
                {likesCount}
              </button>
            )}

            <button type="button" onClick={handleShare} className={barButton} aria-label="Share story">
              <Share2 className="size-5" aria-hidden />
            </button>
          </div>
        </footer>
      </article>

      <button
        type="button"
        onClick={navigateNext}
        className={cn(glassless, "ml-4 hidden md:flex")}
        aria-label={nextStoryId ? "Next story" : "Back to feed"}
      >
        <ChevronRight className="size-6" aria-hidden />
      </button>

      {isOwner && (
        <ConfirmDialog
          isOpen={showDeleteConfirm}
          onClose={() => setShowDeleteConfirm(false)}
          onConfirm={handleDeleteStory}
          isLoading={isDeleting}
          title="Delete story?"
          description="It disappears from everyone's tray, your archive and your highlights. You can't undo this."
          confirmText={isDeleting ? "Deleting…" : "Delete"}
          variant="danger"
        />
      )}

      {isOwner && (
        <StoryHighlightDialog
          open={showHighlightDialog}
          onOpenChange={setShowHighlightDialog}
          storyId={story.id}
          storyMediaUrl={story.mediaUrl}
        />
      )}

      {isOwner && showLikers && <StoryLikersDialog open onOpenChange={setShowLikers} storyId={story.id} />}
    </div>,
    document.body
  );
}
