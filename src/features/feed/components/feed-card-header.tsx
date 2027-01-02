"use client";

import { AiBadge } from "@/features/ai-buddy/components/ai-badge";
import {
  Bot,
  Copy,
  ExternalLink,
  Flag,
  Link2,
  type LucideIcon,
  MoreHorizontal,
  VenetianMask,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { RedditAttribution } from "@/features/reddit/components/reddit-attribution";
import { removePostFromFeeds } from "@/features/feed/lib/feed-mutations";
import { usePostOwnerMenu } from "@/features/feed/hooks/use-post-owner-menu";
import { AnimatedIcon, AnimateRepeat2 } from "@/ui/animated-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/ui/dropdown-menu";
import { PlanFlair } from "@/features/plans/components/plan-flair";
import { VerifiedBadge } from "@/ui/verified-badge";
import type { FeedPost } from "@/lib/feed/feed-post";
import { useFollowingIds } from "@/features/social/hooks/use-following-ids";
import { trackFollow } from "@/lib/browser/ga4";
import { CountryBadge } from "@/features/colleges/components/country-badge";
import { botName, isBotPseudonym } from "@/lib/content/post-display";
import { isCollegeVerifiedUser } from "@/lib/account/user-verification";
import { cn, formatTimeAgo, getCollegeShortName } from "@/lib/utils";

/** "now", "5m", "3h", "4d", "2w", "3mo", "1y": the byline stays on one line on a 360px phone. */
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
  /** Links the college name. Only the post page does; in a feed the whole card is already a link. */
  linkCollege?: boolean;
  /** What to do once the owner removes the post. The feed refreshes itself by default. */
  onDeleted?: () => void;
  /** Shows Follow to signed-out readers and handles their tap. */
  onGuestFollow?: () => void;
}

export function FeedCardHeader({
  post,
  currentUserId,
  onOpenRepostModal,
  onOpenReportModal,
  onShare,
  avatarSlot,
  confession = false,
  linkCollege = false,
  onDeleted,
  onGuestFollow,
}: FeedCardHeaderProps) {
  const router = useRouter();
  const [isUndoingRepost, setIsUndoingRepost] = useState(false);
  const isOwnRepost = Boolean(currentUserId && post.authorId === currentUserId && post.repostOfId);
  const ownerMenu = usePostOwnerMenu(post, { onDeleted });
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
    if (!currentUserId) {
      onGuestFollow?.();
      return;
    }
    if (!post.author?.username || isFollowPending) return;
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
      toast.error(next ? "Couldn't follow. Try again." : "Couldn't unfollow. Try again.");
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
      removePostFromFeeds(post.id);
      // On the repost's own page there is nothing left to refresh.
      if (onDeleted) onDeleted();
      else router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not undo repost");
    } finally {
      setIsUndoingRepost(false);
    }
  }

  // A confession never names its author, even if a row arrives without the anonymous flag.
  const anonymous = post.isAnonymous || post.type === "CONFESSION";
  const isExternalReddit = Boolean(post.externalPost && post.externalPost.source === "reddit");
  const isBotPost = isBotPseudonym(post.pseudonym);

  const authorName = isBotPost
    ? botName(post.pseudonym)
    : anonymous
      ? post.pseudonym
        ? `@${post.pseudonym}`
        : "Anonymous"
      : post.author?.displayName ||
        (isExternalReddit ? `r/${post.externalPost?.subreddit || "reddit"}` : "Student");
  const authorHandle = !isBotPost && !anonymous && post.author?.username ? post.author.username : null;

  const isVerified = Boolean(
    !isBotPost && !anonymous && (post.author?.isCollegeVerified || isCollegeVerifiedUser(post.author))
  );

  const institutionDisplayName = getCollegeShortName(post.institution) || null;

  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger
        onClick={(e) => e.stopPropagation()}
        className="cl-interactive -mt-1 -mr-2.5 flex size-11 items-center justify-center rounded-full text-fg-muted transition-ui hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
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
          Share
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

  const time = (
    <time
      className="shrink-0 whitespace-nowrap tabular-nums"
      dateTime={isoDate(post.createdAt)}
      title={formatTimeAgo(post.createdAt)}
      suppressHydrationWarning
    >
      {compactAgo(post.createdAt)}
    </time>
  );

  const collegeId = post.institution?.slug || post.institution?.id;
  const college = institutionDisplayName && (
    <span className="flex min-w-0 items-center gap-1.5">
      {linkCollege && collegeId ? (
        <Link
          href={`/college/${collegeId}`}
          onClick={(e) => e.stopPropagation()}
          className="-my-3 truncate rounded-xs py-3 hover:text-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {institutionDisplayName}
        </Link>
      ) : (
        <span className="truncate">{institutionDisplayName}</span>
      )}
      <CountryBadge code={post.institution?.countryCode} compact className="shrink-0 px-1 py-0" />
    </span>
  );

  if (confession) {
    return (
      <header className="flex min-w-0 items-center gap-3 select-none">
        <VenetianMask className="size-6 shrink-0 text-fg" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-[0.9375rem] leading-tight font-semibold text-fg">Anonymous</p>
          <p className="flex min-w-0 items-center gap-2 pt-0.5 text-sm leading-tight text-fg-muted">
            {college}
            {time}
          </p>
        </div>
        {menu}
        {ownerMenu.dialog}
      </header>
    );
  }

  const canFollow = Boolean(
    authorHandle && post.authorId && (currentUserId || onGuestFollow) && currentUserId !== post.authorId
  );
  const nameClass = "-my-3 min-w-0 truncate py-3 text-[0.9375rem] leading-tight font-semibold text-fg";

  return (
    <header className="flex min-w-0 items-start gap-3 select-none">
      {avatarSlot && <div className="size-10 shrink-0">{avatarSlot}</div>}

      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex min-w-0 items-center gap-1.5">
          {authorHandle ? (
            <Link
              href={`/@${authorHandle}`}
              title={`@${authorHandle}`}
              onClick={(e) => e.stopPropagation()}
              className={cn(nameClass, "hover:underline")}
            >
              {authorName}
            </Link>
          ) : !anonymous && isExternalReddit ? (
            <a
              href={post.externalPost?.canonicalUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className={cn(nameClass, "hover:underline")}
            >
              {authorName}
            </a>
          ) : (
            <span className={nameClass}>{authorName}</span>
          )}
          {!anonymous && <AiBadge user={post.author} />}
          {isVerified && <VerifiedBadge size="sm" tone="plain" title="Verified student" className="shrink-0" />}
          {!isBotPost && !anonymous && <PlanFlair holder={post.author} />}
          {isBotPost && <Tag icon={Bot}>Bot</Tag>}
          {anonymous && !isBotPost && post.pseudonym && <Tag icon={VenetianMask}>Anonymous</Tag>}
          {authorHandle && (
            <span className="hidden min-w-0 truncate text-sm leading-tight text-fg-subtle sm:inline">
              @{authorHandle}
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-sm leading-tight text-fg-muted">
          {post.community && (
            <Link
              href={`/communities/${post.community.id}`}
              onClick={(e) => e.stopPropagation()}
              title={`c/${post.community.name}`}
              className="-my-3 max-w-48 truncate py-3 font-semibold text-brand-text hover:underline"
            >
              c/{post.community.name}
            </Link>
          )}
          {college}
          {time}
          {post.isEdited && (
            <span title={`Edited ${post.updatedAt ? formatTimeAgo(post.updatedAt) : ""}`}>edited</span>
          )}
          {isExternalReddit && post.author && (
            <a
              href={post.externalPost?.canonicalUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              title={`From r/${post.externalPost?.subreddit || "reddit"}`}
              className="inline-flex items-center gap-1 font-medium hover:text-fg hover:underline"
            >
              r/{post.externalPost?.subreddit}
              <ExternalLink className="size-3" aria-hidden />
            </a>
          )}
          {post.type === "CONFESSION" && <Tag>Confession</Tag>}
          {post.type === "MEME" && <Tag>Meme</Tag>}
          {post.boosted && <Tag tone="reward">Boosted</Tag>}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {post.externalPost && <RedditAttribution externalPost={post.externalPost} variant="subtle" />}
        {canFollow && (
          <button
            type="button"
            onClick={handleToggleFollow}
            aria-label={isFollowing ? `Following ${authorName}. Tap to unfollow` : `Follow ${authorName}`}
            className={cn(
              "relative h-8 cursor-pointer rounded-full px-3 text-sm font-semibold transition-ui after:absolute after:-inset-1.5 after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95",
              isFollowing
                ? "text-fg-subtle hover:bg-surface-muted hover:text-fg"
                : "bg-brand-subtle text-brand-text hover:bg-brand hover:text-brand-fg"
            )}
          >
            {isFollowing ? "Following" : "Follow"}
          </button>
        )}
        {menu}
      </div>
      {ownerMenu.dialog}
    </header>
  );
}

/** A small fact about the post, next to the byline. */
function Tag({
  icon: Icon,
  tone = "neutral",
  children,
}: {
  icon?: LucideIcon;
  tone?: "neutral" | "reward";
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
        tone === "reward" ? "bg-reward-subtle text-reward-text" : "bg-surface-muted text-fg-muted"
      )}
    >
      {Icon && <Icon className="size-3" aria-hidden />}
      {children}
    </span>
  );
}
