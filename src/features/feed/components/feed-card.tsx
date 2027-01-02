"use client";

import { ArrowRight, Flame, Repeat2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { FastCommentsModal } from "./fast-comments-modal";
import { FeedCardActions } from "./feed-card-actions";
import { FeedCardAvatar } from "./feed-card-avatar";
import { FeedCardHeader } from "./feed-card-header";
import { FeedCardNotice, NOTICE_STYLES } from "./feed-card-notice";
import { FeedCardRepostModal } from "./feed-card-repost-modal";
import { FeedSocialContextBar } from "./feed-social-context";
import { PostLikesModal } from "@/features/posts/components/post-likes-modal";
import { StarterBadge } from "@/features/posts/components/starter-badge";
import { RedditGallery } from "@/features/reddit/components/reddit-gallery";
import { RedditVideo } from "@/features/reddit/components/reddit-video";
import { RichText } from "@/features/posts/components/rich-text";
import { notifyAuthRequired } from "@/features/auth/components/auth-required-overlay";
import { startRouteProgress } from "@/ui/route-progress";
import type { FeedPost } from "@/lib/feed/feed-post";
import { trackVote } from "@/lib/browser/ga4";
import { apiRequest, repostPost, voteOnPost } from "@/lib/browser/api";
import { haptics } from "@/lib/browser/haptics";
import {
  botName,
  getBroadcast,
  getDisplayContent,
  getHashtags,
  getPostCta,
  getPostScale,
  hasPostVideo,
  isBotPseudonym,
} from "@/lib/content/post-display";
import { suggestReplies } from "@/lib/content/reply-suggestions";
import { sounds } from "@/lib/browser/sounds";
import { cn, getCollegeShortName } from "@/lib/utils";
import { PollCard } from "@/features/polls/components/poll-card";
import { ReportDialog } from "@/features/moderation/components/report-dialog";
import { ShareStoryModal } from "@/features/stories/components/share-story-modal";

const MAX_HASHTAGS = 4;
/** Taps on these never open the post or count as a double tap. */
const OWN_TAP = "button, a, input, textarea, [data-no-nav], .no-card-nav";

interface FeedCardProps {
  post: FeedPost;
  currentUserId?: string;
  disableNavigation?: boolean;
  /** Confessions feed: the header reads `Anonymous · college · time` and nothing names a person. */
  confession?: boolean;
}

export function FeedCard({ post, currentUserId, disableNavigation, confession = false }: FeedCardProps) {
  const router = useRouter();
  const clickTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [userVote, setUserVote] = useState(post.userVote);
  const collegeDisplayName = getCollegeShortName(post.institution);
  const [votesCount, setVotesCount] = useState(post.votesCount);
  const [commentsCount, setCommentsCount] = useState(post.commentsCount);

  useEffect(() => {
    setUserVote(post.userVote);
    setVotesCount(post.votesCount);
    setCommentsCount(post.commentsCount);
  }, [post.userVote, post.votesCount, post.commentsCount]);

  const [isLoading, setIsLoading] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [showRepostModal, setShowRepostModal] = useState(false);
  const [showShareStoryModal, setShowShareStoryModal] = useState(false);
  const [showCommentsModal, setShowCommentsModal] = useState(false);
  const [quoteThoughts, setQuoteThoughts] = useState("");
  const [isReposting, setIsReposting] = useState(false);
  const [showDoubleTapHeart, setShowDoubleTapHeart] = useState(false);
  const [showLikesModal, setShowLikesModal] = useState(false);
  // One-tap reply chips (welcome posts, wins, birthdays, questions), see
  // src/lib/content/reply-suggestions.ts. Never on your own post or a confession.
  const suggestions = useMemo(
    () => (confession || post.authorId === currentUserId ? null : suggestReplies(post)),
    [confession, post, currentUserId]
  );
  const showSuggestions =
    Boolean(suggestions) && (suggestions?.kind === "welcome" || (commentsCount ?? 0) < 5);
  const [repliedWith, setRepliedWith] = useState<string | null>(null);
  const [sendingReply, setSendingReply] = useState<string | null>(null);

  async function handleQuickReply(e: React.MouseEvent, text: string) {
    e.stopPropagation();
    if (!currentUserId) {
      notifyAuthRequired("comment");
      return;
    }
    setSendingReply(text);
    try {
      await apiRequest(`/api/posts/${post.id}/comments`, "POST", { body: text });
      setRepliedWith(text);
      setCommentsCount((count) => (count ?? 0) + 1);
      haptics.success();
      setShowCommentsModal(true);
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : "Couldn't post. Try again.");
    } finally {
      setSendingReply(null);
    }
  }

  // A confession never names its author, even if a row arrives without the anonymous flag.
  const isConfession = confession || post.type === "CONFESSION";
  const hideAuthor = post.isAnonymous || isConfession;
  const isBotPost = isBotPseudonym(post.pseudonym);
  const authorName = hideAuthor
    ? isBotPost
      ? botName(post.pseudonym)
      : "Anonymous Student"
    : post.author?.displayName || "Student";
  const authorHandle = hideAuthor
    ? isBotPost
      ? botName(post.pseudonym)
      : post.pseudonym || "anonymous"
    : post.author?.username || "student";

  const { title, body, externalPost, author } = post;
  const display = useMemo(() => {
    const notice = getBroadcast(title, hideAuthor ? null : author);
    const source = { title, body, externalPost, isNotice: notice !== null };
    const content = getDisplayContent(source);
    return {
      content,
      scale: getPostScale(content, title),
      hashtags: getHashtags(body), broadcast: notice,
      cta: getPostCta(body),
      hasVideo: hasPostVideo(source),
    };
  }, [title, body, externalPost, author, hideAuthor]);
  const { content: displayContent, hashtags, broadcast, cta } = display;

  async function handleVote() {
    if (isLoading) return;
    const isUpvoted = userVote === 1;
    const newValue = isUpvoted ? 0 : 1;
    const newCount = isUpvoted ? Math.max(0, votesCount - 1) : votesCount + 1;

    if (newValue === 1) {
      sounds.pop();
      haptics.medium();
    } else {
      haptics.light();
    }

    setUserVote(newValue);
    setVotesCount(newCount);
    setIsLoading(true);

    try {
      const data = await voteOnPost(post.id, newValue);
      setUserVote(data.userVote);
      trackVote("post", { item_id: post.id, direction: newValue > 0 ? "up" : newValue < 0 ? "down" : "remove" });
    } catch (error) {
      console.error(error);
      setUserVote(userVote);
      setVotesCount(votesCount);
      // Signed out, the sign-in sheet already says why.
      if (currentUserId) toast.error("Your vote didn't go through. Try again.");
    } finally {
      setIsLoading(false);
    }
  }

  // The tap waits a moment for a double tap. Leaving the page first must cancel it.
  useEffect(() => () => void (clickTimeoutRef.current && clearTimeout(clickTimeoutRef.current)), []);

  function handleCardClick(e?: React.MouseEvent) {
    if (disableNavigation) return;

    if (e) {
      const target = e.target as HTMLElement;
      if (target.closest(`img, ${OWN_TAP}`)) return;

      if (e.detail === 2) {
        handleDoubleTap(e);
        return;
      }
    }

    if (clickTimeoutRef.current) {
      clearTimeout(clickTimeoutRef.current);
      clickTimeoutRef.current = null;
      return;
    }
    clickTimeoutRef.current = setTimeout(() => {
      clickTimeoutRef.current = null;
      startRouteProgress();
      router.push(`/post/${post.id}`);
    }, 240);
  }

  function handleDoubleTap(e: React.MouseEvent) {
    if (e) {
      if ((e.target as HTMLElement).closest(OWN_TAP)) return;
      e.stopPropagation();
    }
    if (clickTimeoutRef.current) {
      clearTimeout(clickTimeoutRef.current);
      clickTimeoutRef.current = null;
    }
    sounds.pop();
    haptics.heartbeat();
    if (userVote !== 1) {
      handleVote();
    }
    setShowDoubleTapHeart(true);
    setTimeout(() => setShowDoubleTapHeart(false), 900);
  }

  /** Opens the share sheet: story image for Instagram, WhatsApp, native share and copy link. */
  function handleSharePost() {
    haptics.success();
    setShowShareStoryModal(true);
  }

  /** Resolves to false when the repost failed, so the button can be tapped again. */
  async function handleExecuteRepost(isQuote: boolean): Promise<boolean> {
    setIsReposting(true);
    try {
      await repostPost(post.id, isQuote ? quoteThoughts : undefined);

      // Light, quick feedback — the button itself carries the animation

      toast.success(isQuote ? "Quote posted" : "Reposted", {
        description: isQuote ? undefined : "Shared to your followers' feeds",
      });
      setShowRepostModal(false);
      setQuoteThoughts("");
      router.refresh();
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't repost. Try again.");
      return false;
    } finally {
      setIsReposting(false);
    }
  }

  const effectiveVotesCount = userVote === 1 && votesCount <= 0 ? 1 : votesCount;
  const quoted =
    post.repostOf && post.repostComment && post.body?.trim() !== post.repostOf.body?.trim() ? post.repostOf : null;

  return (
    <div className="relative w-full min-w-0">
      <article
        onClick={(e) => handleCardClick(e)}
        onDoubleClick={handleDoubleTap}
        onMouseEnter={() => router.prefetch(`/post/${post.id}`)}
        className={cn(
          "board-sheet relative min-w-0 select-none overflow-clip px-4 pt-4 pb-2 sm:px-5",
          !disableNavigation && "cursor-pointer",
          // Confessions are night sheets: the dark tokens apply inside, whatever the page theme is.
          isConfession && "dark",
          broadcast && NOTICE_STYLES[broadcast.priority].sheet
        )}
      >
        <AnimatePresence>
          {showDoubleTapHeart && (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
              <motion.div
                initial={{ scale: 0.2, opacity: 0, rotate: -15 }}
                animate={{ scale: [0.2, 1.45, 1.1], opacity: [0, 1, 0.95], rotate: [0, 8, 0] }}
                exit={{ scale: 1.6, opacity: 0 }}
                transition={{ duration: 0.55, ease: "easeOut" }}
              >
                <Flame className="size-20 fill-brand text-brand" />
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {broadcast && (
          <FeedCardNotice
            priority={broadcast.priority}
            nationwide={post.scope === "INDIA"}
            collegeName={collegeDisplayName}
          />
        )}

        {post.repostOfId && !hideAuthor && (
          <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-fg-muted">
            <Repeat2 className="size-4 shrink-0" aria-hidden="true" />
            {authorName} reposted
          </p>
        )}

        <FeedCardHeader
          post={post}
          confession={confession}
          avatarSlot={confession ? undefined : <FeedCardAvatar post={post} hideAuthor={hideAuthor} />}
          currentUserId={currentUserId}
          onOpenRepostModal={() => setShowRepostModal(true)}
          onOpenReportModal={() => setShowReport(true)}
          onShare={handleSharePost}
        />

        <div className="min-w-0 space-y-3 pt-3">
          {post.isSeeded && <StarterBadge />}

          {post.title && (
            <h3 className="sticker-caption text-[1.375rem] leading-[1.1] break-words text-fg sm:text-2xl sm:leading-[1.1]">
              {broadcast ? broadcast.title : post.title}
            </h3>
          )}

          {displayContent && (
            <div
              className={cn(
                "min-w-0 break-words [overflow-wrap:anywhere] text-fg",
                display.scale === "loud" ? "text-xl font-medium sm:text-[1.375rem]" : "text-base"
              )}
            >
              <RichText
                content={displayContent}
                createdAt={post.createdAt}
                collegeName={collegeDisplayName}
                hasAttachedVideo={display.hasVideo}
                className={display.scale === "loud" ? "leading-snug" : undefined}
              />
            </div>
          )}

          {cta && (
            <a
              href={cta.url}
              target={cta.url.startsWith("http") ? "_blank" : undefined}
              rel={cta.url.startsWith("http") ? "noopener noreferrer" : undefined}
              onClick={(e) => e.stopPropagation()}
              className="inline-flex min-h-11 items-center gap-2 rounded-md bg-fg px-4 text-sm font-semibold text-bg transition-ui hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              {cta.label}
              <ArrowRight className="size-4" aria-hidden="true" />
            </a>
          )}

          {post.externalPost?.contentType === "VIDEO" && post.externalPost.media[0] && (
            <div onClick={(e) => e.stopPropagation()}>
              <RedditVideo media={post.externalPost.media[0]} externalPost={post.externalPost} />
            </div>
          )}

          {post.externalPost?.contentType === "GALLERY" && post.externalPost.media.length > 0 && (
            <div onClick={(e) => e.stopPropagation()}>
              <RedditGallery mediaList={post.externalPost.media} externalPost={post.externalPost} />
            </div>
          )}

          {quoted && (
            <Link
              href={`/post/${quoted.id}`}
              onClick={(e) => e.stopPropagation()}
              className="block space-y-1 rounded-md border border-border p-3.5 text-sm transition-ui hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex min-w-0 items-center gap-1.5 text-fg-muted">
                <span className="shrink-0 font-semibold text-fg">
                  {quoted.isAnonymous || quoted.type === "CONFESSION"
                    ? "Anonymous"
                    : `@${quoted.author?.username || "student"}`}
                </span>
                {quoted.institution?.name && (
                  <span className="truncate">{getCollegeShortName(quoted.institution)}</span>
                )}
              </span>
              <span className="line-clamp-3 leading-relaxed text-fg">{quoted.body}</span>
            </Link>
          )}

          {post.type === "POLL" && post.pollOptions && (
            <div onClick={(e) => e.stopPropagation()}>
              <PollCard post={post} />
            </div>
          )}

          {hashtags.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 text-sm" onClick={(e) => e.stopPropagation()}>
              {hashtags.slice(0, MAX_HASHTAGS).map((tag) => (
                <Link
                  key={tag}
                  href={`/hashtag/${tag}`}
                  className="inline-flex min-h-8 items-center rounded-sm font-medium text-brand-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  #{tag}
                </Link>
              ))}
              {hashtags.length > MAX_HASHTAGS && (
                <span className="text-fg-subtle">+{hashtags.length - MAX_HASHTAGS} more</span>
              )}
            </div>
          )}

          {showSuggestions && suggestions && !repliedWith && (
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:-mx-5 sm:px-5" data-no-nav>
              {suggestions.replies.map((text) => (
                <button
                  key={text}
                  type="button"
                  onClick={(e) => void handleQuickReply(e, text)}
                  disabled={sendingReply !== null}
                  aria-label={`Comment "${text}"`}
                  className="inline-flex min-h-10 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full border border-border-strong px-3.5 text-sm font-medium text-fg transition-ui hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98] disabled:opacity-60"
                >
                  {sendingReply === text ? "Posting…" : text}
                </button>
              ))}
            </div>
          )}
        </div>

        <footer className="min-w-0 pt-2">
          {post.socialContext && <FeedSocialContextBar socialContext={post.socialContext} />}
          {effectiveVotesCount > 0 && disableNavigation && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowLikesModal(true);
              }}
              className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-sm text-sm font-semibold text-fg-muted hover:text-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Flame className="size-4 fill-brand text-brand" aria-hidden="true" />
              {effectiveVotesCount === 1 ? "1 vote" : `${effectiveVotesCount} votes`}
            </button>
          )}
          <FeedCardActions
            post={post}
            userVote={userVote}
            votesCount={effectiveVotesCount}
            commentsCount={commentsCount}
            onVote={handleVote}
            onInstantRepost={() => handleExecuteRepost(false)}
            onShare={handleSharePost}
            onOpenComments={() => setShowCommentsModal(true)}
            onOpenLikes={() => setShowLikesModal(true)}
          />
        </footer>
      </article>

      {/* Outside the sheet, so a click inside a dialog never opens the post. */}
      <PostLikesModal
        postId={post.id}
        isOpen={showLikesModal}
        onClose={() => setShowLikesModal(false)}
        currentUserId={currentUserId}
      />
      <FastCommentsModal
        post={post}
        isOpen={showCommentsModal}
        onClose={() => setShowCommentsModal(false)}
        onCommentCountDelta={(delta) => setCommentsCount((count) => Math.max(0, (count ?? 0) + delta))}
      />
      <FeedCardRepostModal
        isOpen={showRepostModal}
        onClose={() => setShowRepostModal(false)}
        quoteThoughts={quoteThoughts}
        setQuoteThoughts={setQuoteThoughts}
        isReposting={isReposting}
        onExecuteRepost={(isQuote) => void handleExecuteRepost(isQuote)}
        originalPostAuthorHandle={authorHandle}
      />
      <ReportDialog postId={post.id} isOpen={showReport} onClose={() => setShowReport(false)} />
      <ShareStoryModal post={post} isOpen={showShareStoryModal} onClose={() => setShowShareStoryModal(false)} />
    </div>
  );
}
