"use client";

import { AiBadge } from "@/components/ui/ai-badge";
import {
  Bookmark,
  Flag,
  Flame,
  MessageCircle,
  MoreHorizontal,
  Pause,
  Play,
  Repeat2,
  Share2,
  VenetianMask,
  Volume2,
  VolumeX,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { usePostOwnerMenu } from "@/components/feed/use-post-owner-menu";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { FeedSocialContextBar } from "@/components/feed/feed-social-context";
import { StarterBadge } from "@/components/post/starter-badge";
import { AnimatedIcon } from "@/components/ui/animated-icon";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PollCard } from "@/components/ui/poll-card";
import { RichText } from "@/components/ui/rich-text";
import { richTextToPlain, stripInlineMarkdown } from "@/lib/rich-text-blocks";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { useFollowingIds } from "@/hooks/use-following-ids";
import type { FeedPost } from "@/hooks/use-feed";
import { useHlsVideo } from "@/hooks/use-hls-video";
import { useReelTelemetry } from "@/hooks/use-reel-telemetry";
import { trackShare, trackVote } from "@/lib/analytics/ga4";
import { repostPost, voteOnPost } from "@/lib/api";
import type { UserCapability } from "@/lib/capabilities";
import { hasAttachedVideoContent } from "@/lib/embeds";
import { haptics } from "@/lib/haptics";
import { extractMediaAttachments, stripMediaAttachmentMarkers } from "@/lib/media-attachments";
import { sounds } from "@/lib/sounds";
import { isCollegeVerifiedUser } from "@/lib/user-verification";
import { cleanSnippet, cn, formatTimeAgo, getAvatarUrl, getCollegeShortName, initialOf } from "@/lib/utils";
import { extractVideoStreamInfo } from "@/lib/video/stream-helper";

// Dynamically import heavy modals to keep the reels bundle ultra-lightweight
const FeedCardRepostModal = dynamic(
  () => import("@/components/feed/feed-card-repost-modal").then((m) => m.FeedCardRepostModal),
  { ssr: false }
);
const PostLikesModal = dynamic(
  () => import("@/components/post/post-likes-modal").then((m) => m.PostLikesModal),
  { ssr: false }
);
const PreviewLockedModal = dynamic(
  () => import("@/components/preview/preview-locked-modal").then((m) => m.PreviewLockedModal),
  { ssr: false }
);
const ReportDialog = dynamic(() => import("@/components/ui/report-dialog").then((m) => m.ReportDialog), {
  ssr: false,
});
const ShareStoryModal = dynamic(
  () => import("@/components/ui/share-story-modal").then((m) => m.ShareStoryModal),
  { ssr: false }
);

const HASHTAG_EXTRACTION_REGEX = /#([a-zA-Z0-9_-]+)/g;

interface PostReelCardProps {
  post: FeedPost;
  currentUserId?: string;
  onOpenComments: (post: FeedPost) => void;
  isActive?: boolean;
}

export function PostReelCard({ post, currentUserId, onOpenComments, isActive = false }: PostReelCardProps) {
  const [userVote, setUserVote] = useState(post.userVote);
  const [votesCount, setVotesCount] = useState(post.votesCount);
  // Comment totals live in the parent deck (updated with deltas from the
  // comments drawer); this card only reads them.
  const commentsCount = post.commentsCount;
  const [isSaved, setIsSaved] = useState(Boolean(post.isSaved));
  // Landscape clips are letterboxed instead of cropped to fill the portrait frame.
  const [isLandscape, setIsLandscape] = useState(false);
  const [isReposted, setIsReposted] = useState(false);
  const [repostSpin, setRepostSpin] = useState(false);
  const [showRepostBurst, setShowRepostBurst] = useState(false);
  const [showDoubleTapHeart, setShowDoubleTapHeart] = useState(false);

  // Video Reel State (Image 3)
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isMuted, setIsMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const [showPlayPauseRipple, setShowPlayPauseRipple] = useState(false);
  const [isExpandedCaption, setIsExpandedCaption] = useState(false);
  // Seeded from the viewer's followed ids (shared with the feed cards) and kept in sync on toggle.
  const followingIds = useFollowingIds(Boolean(currentUserId));
  const isFollowingAuthor = followingIds.isFollowing(post.authorId);
  const setIsFollowingAuthor = (value: boolean) => {
    if (post.authorId) void followingIds.setFollowing(post.authorId, value);
  };
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const router = useRouter();
  const isOwnPost = Boolean(currentUserId && post.authorId === currentUserId && !post.repostOfId);
  const ownerMenu = usePostOwnerMenu(post, {
    onDeleted: () => {
      // The post page has nothing left to show once its post is gone.
      if (typeof window !== "undefined" && window.location.pathname.startsWith(`/post/${post.id}`)) {
        router.push("/feeds");
      } else {
        router.refresh();
      }
    },
  });

  const [showReport, setShowReport] = useState(false);
  const [showRepostModal, setShowRepostModal] = useState(false);
  const [showShareStoryModal, setShowShareStoryModal] = useState(false);
  const [showLikesModal, setShowLikesModal] = useState(false);
  const [quoteThoughts, setQuoteThoughts] = useState("");
  const [isReposting, setIsReposting] = useState(false);
  const [showLockedModal, setShowLockedModal] = useState(false);
  const [lockedCapability, setLockedCapability] = useState<UserCapability>("LIKE_POST");

  // Resolve uploaded CampusLoop videos through the shared media parser.
  const rawVideoUrl = useMemo(() => {
    const externalVideo = post.externalPost?.media?.find((m) => m.mediaType === "VIDEO" && m.mediaUrl);
    if (externalVideo?.mediaUrl) return externalVideo.mediaUrl;

    return (
      extractMediaAttachments(post.body || "").attachments.find((attachment) => attachment.type === "video")
        ?.url ?? null
    );
  }, [post.body, post.externalPost]);

  const streamInfo = useMemo(() => {
    return extractVideoStreamInfo(rawVideoUrl, post.externalPost?.media);
  }, [rawVideoUrl, post.externalPost]);

  const videoUrl = streamInfo?.hdVideoUrl || rawVideoUrl;

  const { isPlaying, usingHls, togglePlay } = useHlsVideo({
    videoRef,
    audioRef,
    hlsUrl: streamInfo?.hlsUrl,
    videoUrl: streamInfo?.hdVideoUrl || rawVideoUrl,
    audioUrl: streamInfo?.audioUrl,
    isActive,
    isMuted,
    loop: true,
  });

  // Watch %, loops and quick skips feed the reel ranker (one beacon per view).
  const telemetryTags = useMemo(
    () => Array.from((post.body || "").matchAll(HASHTAG_EXTRACTION_REGEX), (m) => m[1].toLowerCase()).slice(0, 5),
    [post.body]
  );
  useReelTelemetry({
    postId: post.id,
    videoRef,
    isActive,
    enabled: Boolean(videoUrl),
    authorId: post.isAnonymous ? null : (post.author?.id ?? null),
    institutionId: post.institution?.id ?? post.institutionId ?? null,
    tags: telemetryTags,
  });

  // Show only author-written text. Media markers and internal media URLs
  // are implementation details and must stay invisible.
  const captionText = useMemo(() => {
    if (!post.body) return "";
    return stripMediaAttachmentMarkers(post.body)
      .replace(/https?:\/\/v\.redd\.it\/[^\s]+/gi, "")
      .replace(/https?:\/\/[^\s]+\.(?:mp4|webm|mov|m3u8)[^\s]*/gi, "")
      .trim();
  }, [post.body]);

  // Split content into clean headline & body description and extract tags without duplication
  const { headline, descriptionText, tags } = useMemo(() => {
    const rawBody = post.body || "";
    const visibleBody = videoUrl ? rawBody.replace(/!\[video:[^\]]*\]\([^)]+\)/gi, "").trim() : rawBody;
    let h = post.title || "";
    let desc = visibleBody;

    if (!h) {
      if (visibleBody.startsWith("# ")) {
        const firstLineEnd = visibleBody.indexOf("\n");
        if (firstLineEnd !== -1) {
          h = visibleBody.slice(2, firstLineEnd).trim();
          desc = visibleBody.slice(firstLineEnd + 1).trim();
        } else {
          h = visibleBody.slice(2).trim();
          desc = "";
        }
      } else {
        const doubleNewlineIdx = visibleBody.indexOf("\n\n");
        if (doubleNewlineIdx > 0 && doubleNewlineIdx <= 55) {
          const candidateTitle = visibleBody.slice(0, doubleNewlineIdx).trim();
          if (
            !candidateTitle.endsWith(".") &&
            !candidateTitle.endsWith("?") &&
            !candidateTitle.endsWith("!")
          ) {
            h = candidateTitle;
            desc = visibleBody.slice(doubleNewlineIdx + 2).trim();
          }
        }
      }
    }

    // Strip trailing hashtags block from description text to prevent duplicate display
    const cleanedDesc = desc.replace(/(\n\s*(?:#[\w-]+\s*)+)$/g, "").trim();

    // Extract hashtags from body
    const rawFoundTags = (rawBody.match(HASHTAG_EXTRACTION_REGEX) || []).map((t) => t.trim());
    const uniqueTags = Array.from(new Set(rawFoundTags));

    // Only tags the author wrote. No invented ones.

    // The headline is plain text: "**What's new**" must not show its asterisks.
    return { headline: stripInlineMarkdown(h), descriptionText: cleanedDesc, tags: uniqueTags.slice(0, 3) };
  }, [post.body, post.title]);

  // Reset local vote/save state only when the card shows a different post. A
  // parent re-render (e.g. a new comment count) must not overwrite a vote the
  // student just cast.
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on the post id on purpose
  useEffect(() => {
    setUserVote(post.userVote);
    setVotesCount(post.votesCount);
    setIsSaved(Boolean(post.isSaved));
  }, [post.id]);

  // Video time update progress
  function handleTimeUpdate() {
    if (!videoRef.current) return;
    const current = videoRef.current.currentTime;
    const duration = videoRef.current.duration || 1;
    setProgress((current / duration) * 100);
  }

  // Toggle Video Play / Pause on tap
  function handleTogglePlay(e: React.MouseEvent) {
    e.stopPropagation();
    if (isMuted) {
      setIsMuted(false);
    }
    togglePlay();
    setShowPlayPauseRipple(true);
    setTimeout(() => setShowPlayPauseRipple(false), 600);
  }

  function handleToggleMute(e: React.MouseEvent) {
    e.stopPropagation();
    setIsMuted((prev) => !prev);
    sounds.tap();
  }

  // A confession reads like the feed: "Anonymous · <college> · <time>", with no handle.
  const confession = post.type === "CONFESSION";
  const authorName = confession
    ? "Anonymous"
    : post.isAnonymous
      ? post.pseudonym || "Anonymous Student"
      : post.author?.displayName || "Student";
  const authorHandle = confession
    ? null
    : post.isAnonymous
      ? post.pseudonym || null
      : post.author?.username || "student";
  const avatarFallback: React.ReactNode = post.isAnonymous ? (
    <VenetianMask className="size-4 text-brand-text" />
  ) : (
    initialOf(post.author?.displayName, "S")
  );
  const avatarUrl = post.isAnonymous
    ? ""
    : getAvatarUrl(post.author?.avatarUrl, post.author?.username ?? "student");

  // Vote / Like handling
  async function handleVote(reactionEmoji?: string) {
    if (!currentUserId) {
      setLockedCapability("LIKE_POST");
      setShowLockedModal(true);
      return;
    }

    const previousVote = userVote;
    const isUpvoted = previousVote === 1;
    const newValue = isUpvoted && !reactionEmoji ? 0 : 1;
    // votesCount is a score (up minus down), so it moves by the vote's change.
    const delta = newValue - previousVote;

    sounds.pop();
    haptics.medium();

    setUserVote(newValue);
    setVotesCount((count) => count + delta);
    if (reactionEmoji) {
      toast.success("Reaction added");
    }

    try {
      const data = await voteOnPost(post.id, newValue);
      trackVote("post", { item_id: post.id, direction: newValue > 0 ? "up" : newValue < 0 ? "down" : "remove" });
      if (typeof data.userVote === "number" && data.userVote !== newValue) {
        // The server kept a different vote: correct the score by the difference.
        const serverVote = data.userVote;
        setUserVote(serverVote);
        setVotesCount((count) => count + (serverVote - newValue));
      }
    } catch {
      setUserVote(previousVote);
      setVotesCount((count) => count - delta);
    }
  }

  // Double-tap heart (Instagram Reels style)
  function handleDoubleTap(e: React.MouseEvent) {
    e.stopPropagation();
    if (!currentUserId) {
      setLockedCapability("LIKE_POST");
      setShowLockedModal(true);
      return;
    }

    setShowDoubleTapHeart(true);
    sounds.pop();
    haptics.success();
    if (userVote !== 1) {
      handleVote();
    }
    setTimeout(() => setShowDoubleTapHeart(false), 850);
  }

  // Repost handling (modal / quote flow)
  async function handleExecuteRepost(isQuote: boolean) {
    if (!currentUserId) {
      setLockedCapability("CREATE_POST");
      setShowLockedModal(true);
      return;
    }

    sounds.tap();
    haptics.medium();
    setIsReposting(true);
    try {
      await repostPost(post.id, isQuote ? quoteThoughts : undefined);
      setIsReposted(true);
      setShowRepostModal(false);
      setQuoteThoughts("");
      toast.success(isQuote ? "Posted with your comment" : "Reposted");
    } catch {
      toast.error("Couldn't repost. Try again.");
    } finally {
      setIsReposting(false);
    }
  }

  // Instant repost (Instagram style): single tap fires immediately with a
  // spin + center burst. Tapping again opens the quote modal for thoughts.
  async function handleInstantRepost() {
    if (!currentUserId) {
      setLockedCapability("CREATE_POST");
      setShowLockedModal(true);
      return;
    }

    if (isReposting) return;
    if (isReposted) {
      setShowRepostModal(true);
      return;
    }
    setIsReposted(true);
    setRepostSpin(true);
    setShowRepostBurst(true);
    sounds.ting();
    haptics.repost();
    setTimeout(() => setRepostSpin(false), 450);
    setTimeout(() => setShowRepostBurst(false), 900);
    try {
      await repostPost(post.id);
      toast.success("Reposted");
    } catch {
      setIsReposted(false);
      toast.error("Couldn't repost. Try again.");
    }
  }

  // Share handling
  function handleShare() {
    sounds.tap();
    haptics.light();
    setShowShareStoryModal(true);
  }

  // Bookmark handling
  async function handleToggleSave() {
    if (!currentUserId) {
      setLockedCapability("LIKE_POST");
      setShowLockedModal(true);
      return;
    }

    sounds.tap();
    haptics.light();
    const nextSaved = !isSaved;
    setIsSaved(nextSaved);
    toast.success(nextSaved ? "Saved" : "Removed from saved");
    try {
      await fetch(`/api/posts/${post.id}/save`, { method: "POST" });
    } catch {
      setIsSaved(!nextSaved);
    }
  }

  // Author follow toggle
  async function handleToggleFollowAuthor(e: React.MouseEvent) {
    e.stopPropagation();
    if (!currentUserId) {
      setLockedCapability("SEND_MESSAGE");
      setShowLockedModal(true);
      return;
    }

    if (!post.authorId || post.isAnonymous || !authorHandle) return;
    const nextFollow = !isFollowingAuthor;
    setIsFollowingAuthor(nextFollow);
    sounds.tap();
    try {
      const endpoint = `/api/profile/${encodeURIComponent(authorHandle)}/follow`;
      const res = await fetch(endpoint, {
        method: nextFollow ? "POST" : "DELETE",
      });
      if (!res.ok) throw new Error("Failed to follow");
      if (nextFollow) {
        toast.success(`Following @${authorHandle}`);
      }
    } catch {
      setIsFollowingAuthor(!nextFollow);
    }
  }

  // ─── UNIFIED POST ACTION BAR (Horizontal, Beautifully Aligned, Clean Touch Targets) ───
  const renderPostActionBar = () => (
    <div className="w-full shrink-0 border-t border-border pt-2.5 pb-0.5 flex items-center justify-between gap-1 select-none text-foreground">
      {/* Left group: like, comment, repost */}
      <div className="flex items-center gap-1 sm:gap-2">
        {/* 1. Like */}
        <motion.button
          type="button"
          onClick={() => handleVote()}
          aria-pressed={userVote === 1}
          aria-label={userVote === 1 ? "Unlike post" : "Like post"}
          whileTap={{ scale: 0.88 }}
          className={cn(
            "h-11 px-3 sm:px-3.5 rounded-full flex items-center gap-1.5 transition-transform text-xs font-bold cursor-pointer group active:scale-95",
            userVote === 1
              ? "bg-brand-subtle text-brand-text border border-brand-subtle-border"
              : "bg-muted/30 hover:bg-muted/60 text-foreground/80 hover:text-brand-text border border-border"
          )}
        >
          <motion.div
            key={userVote === 1 ? "vibed" : "unvibed"}
            initial={userVote === 1 ? { scale: 0.7 } : { scale: 1 }}
            animate={
              userVote === 1
                ? { scale: [1, 1.45, 0.9, 1.15, 1], rotate: [0, -12, 12, -5, 0] }
                : { scale: 1, rotate: 0 }
            }
            transition={{ duration: 0.45, ease: [0.175, 0.885, 0.32, 1.275] }}
          >
            <Flame
              className={cn(
                "size-4 sm:size-4.5 transition-colors",
                userVote === 1
                  ? "fill-brand text-brand-text"
                  : "text-foreground/80 group-hover:text-brand-text fill-none"
              )}
            />
          </motion.div>
          <span
            className={cn(
              "text-xs font-bold tabular-nums transition-colors",
              userVote === 1 ? "text-brand-text font-bold" : "text-foreground/75"
            )}
          >
            {votesCount}
          </span>
        </motion.button>

        {/* 2. Comment */}
        <button
          type="button"
          onClick={() => onOpenComments(post)}
          aria-label="Comment on post"
          className="h-11 px-3 sm:px-3.5 rounded-full flex items-center gap-1.5 transition-transform text-xs font-bold cursor-pointer bg-muted/30 hover:bg-muted/60 text-foreground/80 hover:text-foreground border border-border active:scale-95"
        >
          <AnimatedIcon icon={MessageCircle} animation="pop" size={17} />
          <span className="text-xs font-bold text-foreground/75 tabular-nums">{commentsCount}</span>
        </button>

        {/* 3. Repost */}
        <button
          type="button"
          onClick={handleInstantRepost}
          aria-pressed={isReposted}
          aria-label={isReposted ? "Reposted" : "Repost"}
          className={cn(
            "size-11 rounded-full flex items-center justify-center transition-transform cursor-pointer border active:scale-95",
            isReposted
              ? "bg-brand-subtle text-brand-text border-brand-subtle-border"
              : "bg-muted/30 hover:bg-muted/60 text-foreground/80 hover:text-foreground border border-border"
          )}
        >
          <AnimatedIcon
            icon={Repeat2}
            animation="spin"
            size={17}
            className={cn(
              "transition-transform duration-300 ease-out",
              repostSpin && "rotate-180 scale-125",
              isReposted && !repostSpin && "text-brand-text"
            )}
          />
        </button>
      </div>

      {/* Right Group: Save, Share, More */}
      <div className="flex items-center gap-1 sm:gap-2">
        {/* 4. Bookmark / Save */}
        <button
          type="button"
          onClick={handleToggleSave}
          aria-label="Save post"
          className={cn(
            "size-11 rounded-full flex items-center justify-center transition-transform cursor-pointer border active:scale-95",
            isSaved
              ? "bg-primary/15 text-primary border-primary/35"
              : "bg-muted/30 hover:bg-muted/60 text-foreground/80 hover:text-foreground border border-border"
          )}
        >
          <AnimatedIcon
            icon={Bookmark}
            animation="lift"
            size={17}
            className={cn(isSaved && "fill-primary text-primary")}
          />
        </button>

        {/* 5. Share */}
        <button
          type="button"
          onClick={handleShare}
          aria-label="Share post"
          className="size-11 rounded-full flex items-center justify-center transition-transform cursor-pointer bg-muted/30 hover:bg-muted/60 text-foreground/80 hover:text-foreground border border-border active:scale-95"
        >
          <AnimatedIcon icon={Share2} animation="pop" size={17} />
        </button>

        {/* 6. More Options */}
        <DropdownMenu open={showMoreMenu} onOpenChange={setShowMoreMenu}>
          <DropdownMenuTrigger
            aria-label="More options"
            className="size-11 rounded-full flex items-center justify-center transition-ui cursor-pointer bg-surface-muted hover:bg-surface-sunken text-fg-muted hover:text-fg border border-border active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MoreHorizontal className="size-4.5" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="end" className="w-48">
            {renderMoreMenuItems()}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );

  // ─── VERTICAL REEL ACTION RAIL (Right Pinned for 9:16 Fullscreen Video) ───
  const renderVideoActionRail = () => (
    <div className="absolute right-2.5 sm:right-4 bottom-6 sm:bottom-8 z-30 flex flex-col items-center gap-2.5 sm:gap-3 select-none shrink-0 pointer-events-auto">
      {/* 1. Like */}
      <div className="flex flex-col items-center gap-0.5">
        <motion.button
          type="button"
          onClick={() => handleVote()}
          aria-pressed={userVote === 1}
          aria-label={userVote === 1 ? "Unlike video" : "Like video"}
          whileTap={{ scale: 0.85 }}
          className={cn(
            "size-10 sm:size-11 rounded-full border flex items-center justify-center transition-colors cursor-pointer shadow-lg",
            userVote === 1
              ? "border-brand text-brand-text bg-brand-subtle"
              : "border-white/20 bg-black/45 text-white/90 hover:text-brand-text hover:border-brand-subtle-border"
          )}
        >
          <Flame
            className={cn(
              "size-4.5 sm:size-5 transition-colors",
              userVote === 1 ? "fill-brand text-brand-text" : "fill-none"
            )}
          />
        </motion.button>
        <span
          className={cn(
            "text-xs sm:text-xs font-bold tabular-nums drop-shadow-md",
            userVote === 1 ? "text-brand-text font-bold" : "text-white/80"
          )}
        >
          {votesCount}
        </span>
      </div>

      {/* 2. Comment */}
      <div className="flex flex-col items-center gap-0.5">
        <button
          type="button"
          onClick={() => onOpenComments(post)}
          aria-label="Comment on video"
          className="size-10 sm:size-11 rounded-full border border-white/20 bg-black/45 flex items-center justify-center text-white/90 hover:text-white shadow-lg transition-transform active:scale-95 cursor-pointer"
        >
          <AnimatedIcon icon={MessageCircle} animation="pop" size={19} />
        </button>
        <span className="text-xs sm:text-xs font-bold text-white/80 tabular-nums drop-shadow-md">
          {commentsCount}
        </span>
      </div>

      {/* 3. Repost */}
      <button
        type="button"
        onClick={handleInstantRepost}
        aria-pressed={isReposted}
        aria-label={isReposted ? "Reposted" : "Repost video"}
        className={cn(
          "size-10 sm:size-11 rounded-full border flex items-center justify-center transition-transform cursor-pointer shadow-lg active:scale-95",
          isReposted
            ? "border-brand text-brand-text bg-brand-subtle"
            : "border-white/20 bg-black/45 text-white/90 hover:text-white"
        )}
      >
        <AnimatedIcon
          icon={Repeat2}
          animation="spin"
          size={19}
          className={cn(
            "transition-transform duration-300 ease-out",
            repostSpin && "rotate-180 scale-125",
            isReposted && !repostSpin && "text-brand-text"
          )}
        />
      </button>

      {/* 4. Bookmark */}
      <button
        type="button"
        onClick={handleToggleSave}
        aria-label="Save video"
        className={cn(
          "size-10 sm:size-11 rounded-full border flex items-center justify-center transition-transform cursor-pointer shadow-lg active:scale-95",
          isSaved
            ? "border-primary/50 text-primary bg-primary/25"
            : "border-white/20 bg-black/45 text-white/90 hover:text-white"
        )}
      >
        <AnimatedIcon
          icon={Bookmark}
          animation="lift"
          size={18}
          className={cn(isSaved && "fill-primary text-primary")}
        />
      </button>

      {/* 5. Share */}
      <button
        type="button"
        onClick={handleShare}
        aria-label="Share video"
        className="size-10 sm:size-11 rounded-full border border-white/20 bg-black/45 flex items-center justify-center text-white/90 hover:text-white shadow-lg transition-transform active:scale-95 cursor-pointer"
      >
        <AnimatedIcon icon={Share2} animation="pop" size={18} />
      </button>

      {/* 6. More */}
      <DropdownMenu open={showMoreMenu} onOpenChange={setShowMoreMenu}>
        <DropdownMenuTrigger
          aria-label="More options"
          className="size-10 sm:size-11 rounded-full border border-white/20 bg-black/45 flex items-center justify-center text-white/90 hover:text-white shadow-lg transition-transform active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <MoreHorizontal className="size-4.5" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent side="left" align="end" className="w-48">
          {renderMoreMenuItems()}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );

  // Same owner actions as the feed card: your own post gets Edit, Hide and
  // Delete; anyone else's gets Report. Never Report on your own post.
  const renderMoreMenuItems = () => (
    <>
      <DropdownMenuItem onClick={() => setShowRepostModal(true)}>
        <Repeat2 aria-hidden />
        Repost
      </DropdownMenuItem>
      <DropdownMenuItem onClick={handleShare}>
        <Share2 aria-hidden />
        Copy link
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      {isOwnPost ? (
        ownerMenu.items
      ) : (
        <DropdownMenuItem variant="danger" onClick={() => setShowReport(true)}>
          <Flag aria-hidden />
          Report
        </DropdownMenuItem>
      )}
    </>
  );

  const renderModals = () => (
    <>
      {isOwnPost && ownerMenu.dialog}
      {showRepostModal && (
        <FeedCardRepostModal
          isOpen={showRepostModal}
          onClose={() => setShowRepostModal(false)}
          quoteThoughts={quoteThoughts}
          setQuoteThoughts={setQuoteThoughts}
          onExecuteRepost={handleExecuteRepost}
          originalPostAuthorHandle={authorHandle}
          isReposting={isReposting}
        />
      )}
      {showShareStoryModal && (
        <ShareStoryModal
          isOpen={showShareStoryModal}
          onClose={() => setShowShareStoryModal(false)}
          post={post}
        />
      )}
      {showLikesModal && (
        <PostLikesModal postId={post.id} isOpen={showLikesModal} onClose={() => setShowLikesModal(false)} />
      )}
      {showReport && (
        <ReportDialog postId={post.id} isOpen={showReport} onClose={() => setShowReport(false)} />
      )}
      {showLockedModal && (
        <PreviewLockedModal
          isOpen={showLockedModal}
          onClose={() => setShowLockedModal(false)}
          onOpenUpgrade={() => {
            window.location.href = `/sign-in?returnTo=${encodeURIComponent(window.location.pathname)}`;
          }}
          capability={lockedCapability}
        />
      )}
    </>
  );

  // ─── PURE INSTAGRAM REELS VIDEO LAYOUT ───
  if (videoUrl) {
    return (
      <div className="relative w-full h-full max-w-lg mx-auto flex items-center justify-center overflow-hidden select-none">
        <div
          onDoubleClick={handleDoubleTap}
          onClick={handleTogglePlay}
          className="relative w-full h-full sm:max-w-[420px] sm:max-h-[calc(100dvh-140px)] sm:rounded-3xl overflow-hidden bg-black flex items-center justify-center cursor-pointer select-none"
        >
          {/* 9:16 Video Player & Audio Stream */}
          {/* biome-ignore lint/a11y/useMediaCaption: student-uploaded and Reddit clips ship without caption files */}
          <video
            ref={videoRef}
            loop
            playsInline
            onTimeUpdate={handleTimeUpdate}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              setIsLandscape(v.videoWidth > v.videoHeight);
            }}
            className={cn("w-full h-full", isLandscape ? "object-contain" : "object-cover")}
          />
          {isActive && streamInfo?.audioUrl && !usingHls && (
            // biome-ignore lint/a11y/useMediaCaption: separate audio track of the same captionless clip
            <audio
              ref={audioRef}
              src={streamInfo.audioUrl}
              preload="auto"
              loop
              playsInline
              className="hidden"
            />
          )}

          {/* Double Tap Flame Animation */}
          <AnimatePresence>
            {showDoubleTapHeart && (
              <motion.div
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1.3, opacity: 1 }}
                exit={{ scale: 1.6, opacity: 0 }}
                transition={{ duration: 0.45, ease: "easeOut" }}
                className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center"
              >
                <div className="rounded-full bg-black/40 p-6">
                  <Flame className="size-20 fill-brand text-brand-text" />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Instant Repost Burst Animation */}
          <AnimatePresence>
            {showRepostBurst && (
              <motion.div
                initial={{ scale: 0, opacity: 0, rotate: -90 }}
                animate={{ scale: 1.25, opacity: 1, rotate: 0 }}
                exit={{ scale: 1.7, opacity: 0, rotate: 90 }}
                transition={{ duration: 0.5, ease: "easeOut" }}
                className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center"
              >
                <div className="rounded-full bg-brand-subtle border border-brand-subtle-border p-6">
                  <Repeat2 className="size-20 text-brand-text" strokeWidth={2.25} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Tap Play/Pause Ripple Indicator */}
          <AnimatePresence>
            {showPlayPauseRipple && (
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1.1, opacity: 1 }}
                exit={{ scale: 1.3, opacity: 0 }}
                transition={{ duration: 0.3 }}
                className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
              >
                <div className="size-16 rounded-full bg-black/60 flex items-center justify-center text-white">
                  {isPlaying ? (
                    <Play className="size-7 fill-white ml-0.5" />
                  ) : (
                    <Pause className="size-7 fill-white" />
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Sound Toggle */}
          <button
            type="button"
            onClick={handleToggleMute}
            className="absolute top-4 right-4 z-30 size-9 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/75 transition-colors cursor-pointer"
            aria-label={isMuted ? "Unmute video" : "Mute video"}
          >
            {isMuted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
          </button>

          {/* Bottom Gradient & Author/Caption Info */}
          <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/50 to-transparent p-4 pb-3 pr-16 text-white space-y-2 pointer-events-auto">
            {/* Author details */}
            <div className="flex items-center gap-2.5">
              <Link
                href={post.isAnonymous ? "#" : `/@${authorHandle}`}
                onClick={(e) => {
                  if (post.isAnonymous) e.preventDefault();
                  e.stopPropagation();
                }}
                className="shrink-0 group"
              >
                <Avatar className="size-9 border-2 border-white/40 shrink-0 group-hover:border-white transition-colors">
                  {avatarUrl && <AvatarImage src={avatarUrl} alt={authorName} />}
                  <AvatarFallback className="bg-muted text-foreground text-xs font-bold">
                    {avatarFallback}
                  </AvatarFallback>
                </Avatar>
              </Link>

              <div className="flex items-center gap-1.5 min-w-0">
                {post.isAnonymous ? (
                  <span className="font-bold text-xs sm:text-sm truncate drop-shadow-sm">{authorName}</span>
                ) : (
                  <Link
                    href={`/@${authorHandle}`}
                    onClick={(e) => e.stopPropagation()}
                    className="font-bold text-xs sm:text-sm truncate drop-shadow-sm hover:underline hover:text-white transition-colors"
                  >
                    {authorName}
                  </Link>
                )}
                {!post.isAnonymous && <AiBadge user={post.author} />}
                {!post.isAnonymous && isCollegeVerifiedUser(post.author) && (
                  <VerifiedBadge size="sm" />
                )}
              </div>

              {!post.isAnonymous && post.authorId && post.authorId !== currentUserId && (
                <button
                  type="button"
                  onClick={handleToggleFollowAuthor}
                  className={cn(
                    "ml-1 text-xs font-bold px-2.5 py-1 rounded-full border transition-colors cursor-pointer select-none",
                    isFollowingAuthor
                      ? "bg-white/20 border-white/30 text-white"
                      : "bg-white text-black border-white hover:bg-white/90"
                  )}
                >
                  {isFollowingAuthor ? "Following" : "Follow"}
                </button>
              )}
            </div>

            {/* Caption */}
            {captionText && (
              <div className="text-xs text-white/90 leading-relaxed">
                <p className={cn("transition-colors break-words", !isExpandedCaption && "line-clamp-2")}>
                  {richTextToPlain(captionText)}
                </p>
                {captionText.length > 90 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsExpandedCaption((prev) => !prev);
                    }}
                    className="text-xs font-bold text-white/70 hover:text-white mt-0.5 cursor-pointer"
                  >
                    {isExpandedCaption ? "Show less" : "...more"}
                  </button>
                )}
              </div>
            )}

            {/* Campus Line */}
            {getCollegeShortName(post.institution) && (
              <div className="flex items-center gap-1.5 text-xs text-white/70 font-medium min-w-0">
                <Link
                  href={`/college/${post.institution.slug || post.institution.id || post.institutionId}`}
                  onClick={(e) => e.stopPropagation()}
                  className="hover:underline hover:text-white transition-colors truncate max-w-[200px]"
                >
                  {getCollegeShortName(post.institution).split(",")[0]}
                </Link>
                <span className="text-white/40">·</span>
                <span className="whitespace-nowrap">{formatTimeAgo(new Date(post.createdAt))}</span>
                {post.isEdited && (
                  <span
                    className="text-white/60 text-xs italic"
                    title={`Edited ${post.updatedAt ? formatTimeAgo(new Date(post.updatedAt)) : ""}`}
                  >
                    (edited)
                  </span>
                )}
              </div>
            )}

            {/* Video Progress Scrub Bar */}
            <div className="w-full h-1 bg-white/25 rounded-full overflow-hidden mt-2">
              <div
                className="h-full bg-primary transition-colors duration-100 ease-linear rounded-full"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        </div>

        {renderVideoActionRail()}
        {renderModals()}
      </div>
    );
  }

  // ─── IMMERSIVE FULL-PAGE REEL (BORDERLESS & RESPONSIVE TO ALL LENGTHS) ───
  return (
    <div
      data-no-pull-refresh
      onDoubleClick={handleDoubleTap}
      className="relative w-full h-full flex flex-col justify-between px-4 py-3 sm:px-8 sm:py-5 max-w-2xl mx-auto overflow-hidden"
    >
      {/* Double Tap Flame Animation */}
      <AnimatePresence>
        {showDoubleTapHeart && (
          <motion.div
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1.3, opacity: 1 }}
            exit={{ scale: 1.6, opacity: 0 }}
            transition={{ duration: 0.45, ease: "easeOut" }}
            className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center"
          >
            <div className="rounded-full bg-black/40 p-6">
              <Flame className="size-20 fill-brand text-brand-text" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Instant Repost Burst Animation */}
      <AnimatePresence>
        {showRepostBurst && (
          <motion.div
            initial={{ scale: 0, opacity: 0, rotate: -90 }}
            animate={{ scale: 1.25, opacity: 1, rotate: 0 }}
            exit={{ scale: 1.7, opacity: 0, rotate: 90 }}
            transition={{ duration: 0.5, ease: "easeOut" }}
            className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center"
          >
            <div className="rounded-full bg-brand-subtle border border-brand-subtle-border p-6">
              <Repeat2 className="size-20 text-brand-text" strokeWidth={2.25} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── Top Author Header ─── */}
      <div className="flex items-center justify-between gap-3 min-w-0 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href={post.isAnonymous ? "#" : `/@${authorHandle}`}
            onClick={(e) => {
              if (post.isAnonymous) e.preventDefault();
              e.stopPropagation();
            }}
            className="relative shrink-0 group"
          >
            <Avatar className="size-10 sm:size-11 border border-white/20 shadow-md">
              {avatarUrl && <AvatarImage src={avatarUrl} alt={authorName} />}
              <AvatarFallback className="bg-brand-subtle text-brand-text font-bold text-xs">
                {avatarFallback}
              </AvatarFallback>
            </Avatar>
          </Link>

          {confession ? (
            <p className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-muted-foreground">
              <span className="font-bold text-sm sm:text-base text-foreground shrink-0">{authorName}</span>
              {getCollegeShortName(post.institution) && (
                <>
                  <span aria-hidden className="text-muted-foreground/40 shrink-0">·</span>
                  <span className="truncate min-w-0 font-medium">{getCollegeShortName(post.institution)}</span>
                </>
              )}
              <span aria-hidden className="text-muted-foreground/40 shrink-0">·</span>
              <span className="shrink-0 whitespace-nowrap font-medium">
                {formatTimeAgo(new Date(post.createdAt))}
              </span>
            </p>
          ) : (
          <div className="min-w-0 flex-1 leading-tight">
            <div className="flex items-center gap-1.5 min-w-0">
              {post.isAnonymous ? (
                <span className="font-bold text-sm sm:text-base text-foreground truncate min-w-0">
                  {authorName}
                </span>
              ) : (
                <Link
                  href={`/@${authorHandle}`}
                  onClick={(e) => e.stopPropagation()}
                  className="font-bold text-sm sm:text-base text-foreground truncate min-w-0 hover:underline hover:text-primary transition-colors"
                >
                  {authorName}
                </Link>
              )}
              {!post.isAnonymous && <AiBadge user={post.author} />}
              {!post.isAnonymous && isCollegeVerifiedUser(post.author) && (
                <VerifiedBadge size="sm" tone="plain" title="Verified student" className="-ml-0.5" />
              )}
            </div>

            <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-0.5 min-w-0">
              {authorHandle &&
                (post.isAnonymous ? (
                  <span className="truncate min-w-0 text-muted-foreground/90 font-medium">
                    @{authorHandle}
                  </span>
                ) : (
                  <Link
                    href={`/@${authorHandle}`}
                    onClick={(e) => e.stopPropagation()}
                    className="truncate min-w-0 text-muted-foreground/90 font-medium hover:underline hover:text-foreground transition-colors"
                  >
                    @{authorHandle}
                  </Link>
                ))}
              <span className="text-muted-foreground/40 shrink-0">·</span>
              <span className="text-muted-foreground/90 shrink-0 whitespace-nowrap font-medium">
                {formatTimeAgo(new Date(post.createdAt))}
              </span>
              {post.isEdited && (
                <span
                  className="text-muted-foreground/60 text-xs italic shrink-0"
                  title={`Edited ${post.updatedAt ? formatTimeAgo(new Date(post.updatedAt)) : ""}`}
                >
                  (edited)
                </span>
              )}
            </div>

            {getCollegeShortName(post.institution) && (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground/80 mt-0.5 min-w-0">
                <span className="size-1.5 rounded-full bg-success ring-2 ring-success/20 shrink-0" />
                <Link
                  href={`/college/${post.institution.slug || post.institution.id || post.institutionId}`}
                  onClick={(e) => e.stopPropagation()}
                  className="truncate font-medium text-foreground/85 max-w-[200px] hover:underline hover:text-foreground transition-colors"
                >
                  {getCollegeShortName(post.institution)}
                </Link>
              </div>
            )}
          </div>
          )}
        </div>

        {/* Follow Button if not own post and not anonymous */}
        {!post.isAnonymous && post.authorId && currentUserId !== post.authorId && (
          <button
            type="button"
            onClick={handleToggleFollowAuthor}
            className={cn(
              "px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer shrink-0 shadow-xs",
              isFollowingAuthor
                ? "bg-white/10 text-white/80 hover:bg-white/15 border border-white/20"
                : "bg-primary text-primary-foreground hover:bg-primary/90"
            )}
          >
            {isFollowingAuthor ? "Following" : "Follow"}
          </button>
        )}
      </div>

      {/* ─── Main Content Body (Natural top-aligned scroll, full reading without clipping) ─── */}
      <div
        data-no-pull-refresh
        className="flex-1 min-h-0 flex flex-col justify-start overflow-y-auto no-scrollbar space-y-3 sm:space-y-4 py-3 pb-2"
      >
        {post.isSeeded && <StarterBadge />}

        {headline && (
          <h2 className="text-lg sm:text-xl md:text-2xl font-bold text-foreground tracking-tight leading-snug">
            {headline}
          </h2>
        )}

        {descriptionText && (
          <div
            className={cn(
              "leading-relaxed font-normal text-foreground/95",
              descriptionText.length < 140
                ? "text-base sm:text-lg md:text-xl font-medium"
                : descriptionText.length < 300
                  ? "text-[15px] sm:text-base md:text-lg"
                  : "text-sm sm:text-[15px] md:text-base"
            )}
          >
            <RichText
              content={descriptionText}
              createdAt={post.createdAt}
              collegeName={getCollegeShortName(post.institution)}
              hasAttachedVideo={Boolean(videoUrl) || hasAttachedVideoContent(post.body)}
            />
          </div>
        )}

        {/* Embedded Repost */}
        {post.repostOf && Boolean(post.repostComment) && post.body?.trim() !== post.repostOf.body?.trim() && (
          <div className="rounded-2xl border border-border bg-surface-muted p-3.5 text-xs space-y-1.5">
            <div className="flex items-center gap-1.5 text-muted-foreground font-semibold">
              <Link
                href={`/@${post.repostOf.author?.username || "student"}`}
                onClick={(e) => e.stopPropagation()}
                className="font-bold text-foreground hover:underline transition-colors"
              >
                @{post.repostOf.author?.username || "student"}
              </Link>
              {post.repostOf.institution && (
                <>
                  <span>·</span>
                  <Link
                    href={`/college/${post.repostOf.institution.slug || post.repostOf.institution.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="hover:underline hover:text-foreground transition-colors"
                  >
                    {getCollegeShortName(post.repostOf.institution)}
                  </Link>
                </>
              )}
            </div>
            <p className="text-foreground/90 line-clamp-3 leading-relaxed whitespace-pre-line break-words">
              {richTextToPlain(post.repostOf.body)}
            </p>
          </div>
        )}

        {/* Poll Component */}
        {post.type === "POLL" && post.pollOptions && (
          <div className="pt-1">
            <PollCard post={post} />
          </div>
        )}

        {/* Hashtags / Topic Tags (Rendered cleanly ONCE) */}
        {tags.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap pt-1">
            {tags.map((tag, idx) => (
              <Link
                key={tag}
                href={`/hashtag/${encodeURIComponent(tag.replace(/^#/, "").toLowerCase())}`}
                onClick={(e) => e.stopPropagation()}
                className={cn(
                  "text-xs font-bold px-3 py-1 rounded-full transition-colors select-none hover:opacity-90",
                  idx === 0
                    ? "bg-brand-subtle/70 border border-brand-subtle-border/40 text-brand-text hover:bg-brand-subtle/80"
                    : "bg-muted/70 border border-border text-foreground/75 hover:bg-muted hover:text-foreground"
                )}
              >
                {tag.startsWith("#") ? tag : `#${tag}`}
              </Link>
            ))}
          </div>
        )}
      </div>

      {post.socialContext && (
        <div className="shrink-0 px-1 pt-1">
          <FeedSocialContextBar socialContext={post.socialContext} />
        </div>
      )}

      {renderPostActionBar()}
      {renderModals()}
    </div>
  );
}
