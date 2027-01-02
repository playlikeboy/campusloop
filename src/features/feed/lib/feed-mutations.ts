/**
 * Optimistic changes to the feed: a new post shows at once, a deleted one goes at once.
 *
 * SWR's filtered `mutate` skips infinite queries, so a mounted feed cannot be patched
 * from outside. Changes are kept here instead, and useFeed re-reads them when notified.
 */

import type { FeedPost } from "@/lib/feed/feed-post";

// In-memory feed cache shared across mounts
export const feedPagesCache = new Map<string, FeedPost[][]>();
export const feedSizeCache = new Map<string, number>();

/**
 * Posts published in this session that may not be visible to the feed API yet.
 * useFeed merges them into the top of the list, so a just-published post is
 * always on top, whichever route the author came from. An open feed asks only for
 * posts older than its own start, so a short limit would make the post vanish again.
 */
const PENDING_TTL_MS = 10 * 60_000;
const pendingPosts = new Map<string, { post: FeedPost; addedAt: number }>();

/** Posts deleted or hidden in this session. Loaded pages can still hold them. */
const removedPostIds = new Set<string>();

const listeners = new Set<() => void>();
let version = 0;

function notifyFeeds() {
  version += 1;
  for (const listener of listeners) listener();
}

/** For useSyncExternalStore: mounted feeds render again after every change below. */
export function subscribeToFeedChanges(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getFeedChangeVersion() {
  return version;
}

function prunePending() {
  const now = Date.now();
  for (const [id, entry] of pendingPosts.entries()) {
    if (now - entry.addedAt > PENDING_TTL_MS) pendingPosts.delete(id);
  }
}

/** Recently published posts, newest first, for merging into the top of a feed page. */
export function getPendingFeedPosts(): FeedPost[] {
  prunePending();
  return Array.from(pendingPosts.values())
    .sort((a, b) => b.addedAt - a.addedAt)
    .map((entry) => entry.post);
}

export interface FeedFilter {
  type?: string;
  sort?: string;
  visibility?: string;
  hashtag?: string;
}

/** True when a just-published post belongs in a feed with these filters. */
export function matchesFeed(post: FeedPost, { type, sort, visibility, hashtag }: FeedFilter): boolean {
  const wantedType = sort === "memes" ? "MEME" : type;
  if (wantedType && wantedType !== "ALL" && post.type !== wantedType) return false;

  const unnamed = post.isAnonymous || post.type === "CONFESSION";
  if (visibility === "anonymous" && !unnamed) return false;
  if ((visibility === "public" || visibility === "verified") && unnamed) return false;

  const tag = hashtag?.replace(/^#/, "").toLowerCase();
  if (!tag) return true;
  const postTags: string[] = post.body.toLowerCase().match(/#[\p{L}\p{N}\p{M}_-]+/gu) ?? [];
  return postTags.includes(`#${tag}`);
}

/** Shows a new post on top of every feed it belongs to, before the server answers. */
export function optimisticAddPost(newPost: FeedPost) {
  prunePending();
  pendingPosts.set(newPost.id, { post: newPost, addedAt: Date.now() });
  notifyFeeds();
}

/** Replaces a temporary optimistic post with the confirmed server post. */
export function confirmOptimisticPost(tempId: string, realPost: FeedPost) {
  // Stays pending so it survives the next feed fetch while replication catches up.
  const existing = pendingPosts.get(tempId);
  pendingPosts.delete(tempId);
  pendingPosts.set(realPost.id, { post: realPost, addedAt: existing?.addedAt ?? Date.now() });
  notifyFeeds();
}

/** Takes a temporary optimistic post back out when the request fails. */
export function revertOptimisticPost(tempId: string) {
  pendingPosts.delete(tempId);
  notifyFeeds();
}

/** Takes a deleted or hidden post out of every feed that has already loaded it. */
export function removePostFromFeeds(postId: string) {
  pendingPosts.delete(postId);
  removedPostIds.add(postId);
  notifyFeeds();
}

/** Lets a post show again, e.g. after "Show on feed again". */
export function restorePostToFeeds(postId: string) {
  if (removedPostIds.delete(postId)) notifyFeeds();
}

export function isRemovedFromFeeds(postId: string) {
  return removedPostIds.has(postId);
}
