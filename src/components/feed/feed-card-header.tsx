"use client";

import { AiBadge } from "@/components/ui/ai-badge";
import {
  Bot,
  Copy,
  ExternalLink,
  Flag,
  Link2,
  MoreHorizontal,
  VenetianMask,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { useSWRConfig } from "swr";
import { RedditAttribution } from "@/components/reddit/reddit-attribution";
import { usePostOwnerMenu } from "@/components/feed/use-post-owner-menu";
import { AnimatedIcon, AnimateRepeat2 } from "@/components/ui/animated-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PlanFlair } from "@/components/plans/plan-flair";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import type { FeedPost } from "@/hooks/use-feed";
import { useFollowingIds } from "@/hooks/use-following-ids";
import { trackFollow } from "@/lib/analytics/ga4";
import { CountryBadge } from "@/components/colleges/country-badge";
import { isCollegeVerifiedUser } from "@/lib/user-verification";
import { cn, formatTimeAgo, getCollegeShortName } from "@/lib/utils";

/** "now", "5m", "3h", "4d", "2w", "3mo", "1y": fits the one-line confession header on a 360px phone. */
function compactAgo(value: Date | string): string {
  const seconds = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
  if (!Number.isFinite(seconds)) return "";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  if (days < 30) return `${Math.floor(days / 7)}w`;
  if (days < 365) return `${Math.floor(days / 30)}mo`;
  return `${Math.floor(days / 365)}y`;
}

function isoDate(value: Date | string): string | undefined {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

interface FeedCardHeaderProps {
  post: FeedPost;
  currentUserId?: string;
  onOpenRepostModal: () => void;
  onOpenReportModal: () => void;
  onShare: () => void;
  avatarSlot?: React.ReactNode;
  /** Confessions feed: one line, `Anonymous · college · time`, no avatar, nothing that names a person. */
  confession?: boolean;
}

export function FeedCardHeader({
  post,
  currentUserId,
  onOpenRepostModal,
  onOpenReportModal,
  onShare,
  avatarSlot,
  confession = false,
}: FeedCardHeaderProps) {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const [isUndoingRepost, setIsUndoingRepost] = useState(false);
  const isOwnRepost = Boolean(currentUserId && post.authorId === currentUserId && post.repostOfId);
  const ownerMenu = usePostOwnerMenu(post);
  // Seeded from the viewer's followed ids (one shared request for every card) and
  // updated there on toggle, so all of this author's cards flip together.
  const following = useFollowingIds(Boolean(currentUserId));
  const isFollowing = following.isFollowing(post.authorId);
  const setIsFollowing = (value: boolean) => {
    if (post.authorId) void following.setFollowing(post.authorId, value);
  };
  const [isFollowPending, setIsFollowPending] = useState(false);

  async function handleToggleFollow(e: React.MouseEvent) {
    e.stopPropagation();
    if (!currentUserId || !post.author?.username || isFollowPending) return;
    const next = !isFollowing;
    setIsFollowing(next);
    setIsFollowPending(true);
    try {
      const res = await fetch(`/api/profile/${encodeURIComponent(post.author.username)}/follow`, {
        method: next ? "POST" : "DELETE",
      });
      if (!res.ok) throw new Error("Failed");
      if (next) {
        trackFollow(post.author.username);
        toast.success(`Following @${post.author.username}`);
      }
    } catch {
      setIsFollowing(!next);
    } finally {
      setIsFollowPending(false);
    }
  }

  async function handleUndoRepost() {
    if (!isOwnRepost || isUndoingRepost) return;
    setIsUndoingRepost(true);

    try {
      const response = await fetch(`/api/posts/${encodeURIComponent(post.id)}/repost`, {
        method: "DELETE",
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(result?.error || "Could not undo repost");
      }

      toast.success("Repost removed");
      await mutate((key) => typeof key === "string" && key.includes("/api/feed"));
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not undo repost");
    } finally {
      setIsUndoingRepost(false);
    }
  }

  // A confession never names its author, even if a row arrives without the anonymous flag.
  const anonymous = post.isAnonymous || post.type === "CONFESSION";
  const isExternalReddit = Boolean(post.externalPost && post.externalPost.source === "reddit");
  const isBotPost = Boolean(
    post.pseudonym && (post.pseudonym.startsWith("\u{1F916}") || post.pseudonym.toLowerCase().includes("bot"))
  );
  const cleanBotPseudonym = post.pseudonym?.replace(/^[\u{1F916}\s]+/u, "").trim();

  const authorName = isBotPost
    ? cleanBotPseudonym || "Bot"
    : anonymous
      ? post.pseudonym
        ? `@${post.pseudonym}`
        : "Anonymous Student"
      : post.author?.displayName ||
        (isExternalReddit ? `r/${post.externalPost?.subreddit || "reddit"}` : "Student");

  const authorHandle = isBotPost
    ? cleanBotPseudonym
      ? `@${cleanBotPseudonym}`
      : "@bot"
    : anonymous
      ? null
      : post.author?.username
        ? `@${post.author.username}`
        : null;

  const isVerified = Boolean(
    !isBotPost && !anonymous && (post.author?.isCollegeVerified || isCollegeVerifiedUser(post.author))
  );

  const institutionDisplayName = getCollegeShortName(post.institution) || null;

  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger
        onClick={(e) => e.stopPropagation()}
        className="cl-interactive flex size-11 -m-1.5 items-center justify-center rounded-full text-fg-muted transition-ui hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
        aria-label="Post options"
      >
        <MoreHorizontal className="size-5" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        {isOwnRepost ? (
          <DropdownMenuItem
            variant="danger"
            disabled={isUndoingRepost}
            onClick={() => void handleUndoRepost()}
          >
            <AnimatedIcon icon={AnimateRepeat2} animation="nudge-right" size={16} />
            {isUndoingRepost ? "Undoing repost…" : "Undo repost"}
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onClick={onOpenRepostModal}>
            <AnimatedIcon icon={AnimateRepeat2} animation="nudge-right" size={16} />
            Repost or quote
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={onShare}>
          <Link2 aria-hidden />
          Copy link
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={async () => {
            if (typeof navigator === "undefined" || !navigator.clipboard) return;
            try {
              await navigator.clipboard.writeText(post.body || "");
              toast.success("Text copied");
            } catch {
              toast.error("Couldn't copy. Select the text and copy it yourself.");
            }
          }}
        >
          <Copy aria-hidden />
          Copy text
        </DropdownMenuItem>
        {currentUserId && post.authorId === currentUserId && !post.repostOfId ? (
          <>
            <DropdownMenuSeparator />
            {ownerMenu.items}
          </>
        ) : (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="danger" onClick={onOpenReportModal}>
              <Flag aria-hidden />
              Report post
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  if (confession) {
    return (
      <div className="w-full min-w-0 pb-0.5 select-none">
        <div className="flex items-center gap-3 w-full min-w-0">
          <p className="flex flex-1 min-w-0 items-center gap-1.5 text-xs text-fg-subtle">
            <VenetianMask className="size-4 shrink-0 text-fg-muted" aria-hidden />
            <span className="font-semibold text-[15px] text-fg shrink-0">Anonymous</span>
            {institutionDisplayName && (
              <>
                <span aria-hidden>·</span>
                <span className="font-medium text-fg-muted truncate">{institutionDisplayName}</span>
                <CountryBadge code={post.institution?.countryCode} compact className="px-1 py-0" />
              </>
            )}
            <span aria-hidden>·</span>
            <time
              className="whitespace-nowrap shrink-0 tabular-nums"
              dateTime={isoDate(post.createdAt)}
              title={formatTimeAgo(post.createdAt)}
              suppressHydrationWarning
            >
              {compactAgo(post.createdAt)}
            </time>
          </p>
          <div className="flex items-center shrink-0 ml-auto">{menu}</div>
        </div>
        {ownerMenu.dialog}
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 pb-0.5 select-none">
      <div className="flex items-center gap-3 w-full min-w-0">
        {/* Author Avatar (fixed 40x40px) */}
        {avatarSlot && <div className="size-10 shrink-0">{avatarSlot}</div>}

        {/* Author Details + Badges */}
        <div className="flex-1 min-w-0 flex flex-col justify-center">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            {!isBotPost && !anonymous && post.author?.username ? (
              <Link
                href={`/@${post.author.username}`}
                onClick={(e) => e.stopPropagation()}
                className="font-semibold text-[15px] text-fg hover:underline truncate max-w-[160px] sm:max-w-[220px] shrink-0"
              >
                {authorName}
              </Link>
            ) : !anonymous && isExternalReddit ? (
              <a
                href={post.externalPost?.canonicalUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="font-semibold text-[15px] text-fg hover:underline truncate max-w-[160px] sm:max-w-[220px] shrink-0"
              >
                {authorName}
              </a>
            ) : (
              <span className="font-semibold text-[15px] text-fg truncate max-w-[160px] sm:max-w-[220px] shrink-0">
                {authorName}
              </span>
            )}

            {!anonymous && <AiBadge user={post.author} />}

            {isVerified && <VerifiedBadge size="sm" tone="plain" title="Verified student" className="-ml-0.5" />}

            {!isBotPost && !anonymous && <PlanFlair holder={post.author} />}

            {!isBotPost &&
              !anonymous &&
              post.authorId &&
              currentUserId &&
              currentUserId !== post.authorId &&
              post.author?.username && (
                <button
                  type="button"
                  onClick={handleToggleFollow}
                  className={cn(
                    "relative h-6 px-2.5 rounded-full text-xs font-semibold transition-ui cursor-pointer shrink-0 active:scale-95 after:absolute after:-inset-2.5 after:content-['']",
                    isFollowing
                      ? "bg-surface-muted text-fg-muted hover:bg-surface-sunken"
                      : "bg-brand-subtle text-brand-text hover:bg-brand hover:text-brand-fg"
                  )}
                >
                  {isFollowing ? "Following" : "Follow"}
                </button>
              )}

            {isBotPost && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-muted text-fg-muted text-xs font-medium shrink-0">
                <Bot className="size-3" aria-hidden />
                <span>Bot</span>
              </span>
            )}

            {anonymous && !isBotPost && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-muted text-fg-muted text-xs font-medium shrink-0">
                <VenetianMask className="size-3" aria-hidden />
                <span>Anonymous</span>
              </span>
            )}

            {authorHandle && (
              <span className="text-fg-subtle text-xs truncate max-w-[90px] sm:max-w-[130px] shrink-0">
                {authorHandle}
              </span>
            )}

            {isExternalReddit && (
              <a
                href={post.externalPost?.canonicalUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-muted hover:bg-surface-sunken text-fg-muted text-xs font-medium shrink-0 transition-ui"
                title={`From r/${post.externalPost?.subreddit || "reddit"}`}
              >
                <span>r/{post.externalPost?.subreddit}</span>
                <ExternalLink className="size-3" aria-hidden />
              </a>
            )}
          </div>

          {/* Subtitle: College Tag · Timestamp · Tags */}
          <div className="flex items-center gap-1.5 text-xs text-fg-subtle min-w-0 pt-0.5 flex-wrap">
            {institutionDisplayName && (
              <>
                <span className="font-medium text-fg-muted truncate max-w-[130px] sm:max-w-[180px]">
                  {institutionDisplayName}
                </span>
                <CountryBadge code={post.institution?.countryCode} compact className="px-1 py-0" />
                <span aria-hidden>·</span>
              </>
            )}
            <time className="whitespace-nowrap shrink-0 tabular-nums" dateTime={isoDate(post.createdAt)}>
              {formatTimeAgo(post.createdAt)}
            </time>
            {post.isEdited && (
              <span
                className="text-fg-subtle text-xs shrink-0"
                title={`Edited ${post.updatedAt ? formatTimeAgo(post.updatedAt) : ""}`}
              >
                (edited)
              </span>
            )}
            {post.type === "CONFESSION" && (
              <span className="text-xs font-medium px-2 rounded-full bg-surface-muted text-fg-muted shrink-0">
                Confession
              </span>
            )}
            {post.boosted && (
              <span className="text-xs font-medium px-2 rounded-full bg-reward-subtle text-reward-text shrink-0">
                Boosted
              </span>
            )}
            {post.type === "MEME" && (
              <span className="text-xs font-medium px-2 rounded-full bg-surface-muted text-fg-muted shrink-0">
                Meme
              </span>
            )}
          </div>
        </div>

        {/* Right Actions: Context menu pushed to far top-right using ml-auto */}
        <div className="flex items-center gap-1.5 shrink-0 ml-auto self-start pt-0.5">
          {post.externalPost && <RedditAttribution externalPost={post.externalPost} variant="subtle" />}

          {menu}
        </div>
      </div>

      {/* Optional Context Sub-Row: Community & College */}
      {post.community && (
        <div className="pt-0.5 text-xs font-medium text-fg-muted truncate">
          <Link
            href={`/communities/${post.community.id}`}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex max-w-full items-center gap-1 font-semibold text-brand-text hover:underline truncate"
            title={`c/${post.community.name}`}
          >
            <span>c/{post.community.name}</span>
          </Link>
        </div>
      )}

      {ownerMenu.dialog}
    </div>
  );
}
