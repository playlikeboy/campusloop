/** The shape of a post as every feed, profile and post page receives it. Types only. */
import type { Institution, Post, UserProfile } from "@/server/db/schema";

export type TopCommentPreview = {
  id: string;
  body: string;
  createdAt: Date | string;
  isAnonymous: boolean;
  pseudonym?: string | null;
  author?: {
    id?: string;
    username?: string | null;
    displayName?: string | null;
    avatarUrl?: string | null;
    points?: number | null;
  } | null;
};

export type ExternalPostMedia = {
  id: string;
  mediaType: "IMAGE" | "VIDEO" | "GIF" | "LINK";
  mediaUrl: string;
  previewUrl?: string | null;
  thumbnailUrl?: string | null;
  hlsUrl?: string | null;
  dashUrl?: string | null;
  width?: number | null;
  height?: number | null;
  duration?: number | null;
  isGif: boolean;
  position: number;
};

export type ExternalPostInfo = {
  id: string;
  source: "reddit" | "twitter" | "youtube";
  externalId: string;
  subreddit: string | null;
  externalAuthor: string | null;
  permalink: string;
  canonicalUrl: string;
  score: number;
  commentCount: number;
  contentType: "TEXT" | "IMAGE" | "VIDEO" | "GIF" | "GALLERY" | "LINK" | "OTHER";
  media: ExternalPostMedia[];
};

export type SocialActivityType = "LIKE" | "COMMENT" | "REPOST";

export type FeedSocialActor = {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  actions: SocialActivityType[];
  latestAt: string;
};

export type FeedSocialContext = {
  actors: FeedSocialActor[];
  totalActors: number;
};

export type FeedPost = Post & {
  // Stripped to null by the server for anonymous posts.
  author: UserProfile | null;
  institution: Institution;
  community?: { id: string; name: string } | null;
  repostOf?: (Post & { author: UserProfile | null; institution?: Institution }) | null;
  votesCount: number;
  commentsCount: number;
  userVote: number;
  topComment?: TopCommentPreview | null;
  pollOptions?: {
    id: string;
    text: string;
    votesCount: number;
    userVoted: boolean;
  }[];
  hasVotedPoll?: boolean;
  totalPollVotes?: number;
  isSaved?: boolean;
  externalPost?: ExternalPostInfo | null;
  socialContext?: FeedSocialContext | null;
  /** A Pro member's weekly boost is live on this post. */
  boosted?: boolean;
};
