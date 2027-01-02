import { describe, expect, it, vi } from "vitest";
import type { FeedPost } from "@/lib/feed/feed-post";
import {
  confirmOptimisticPost,
  getFeedChangeVersion,
  getPendingFeedPosts,
  isRemovedFromFeeds,
  matchesFeed,
  optimisticAddPost,
  removePostFromFeeds,
  restorePostToFeeds,
  revertOptimisticPost,
  subscribeToFeedChanges,
} from "./feed-mutations";

function makePost(overrides: Partial<FeedPost> = {}): FeedPost {
  return { id: "p1", type: "NORMAL", body: "hello", isAnonymous: false, ...overrides } as FeedPost;
}

const pendingIds = () => getPendingFeedPosts().map((post) => post.id);

describe("matchesFeed", () => {
  it("shows a new post in the unfiltered feed", () => {
    expect(matchesFeed(makePost(), { type: "ALL", visibility: "all" })).toBe(true);
    expect(matchesFeed(makePost(), {})).toBe(true);
  });

  it("keeps a normal post out of confessions, polls and memes", () => {
    expect(matchesFeed(makePost(), { type: "CONFESSION" })).toBe(false);
    expect(matchesFeed(makePost(), { type: "POLL" })).toBe(false);
    expect(matchesFeed(makePost(), { type: "ALL", sort: "memes" })).toBe(false);
    expect(matchesFeed(makePost({ type: "POLL" }), { type: "POLL" })).toBe(true);
  });

  it("needs the whole hashtag, whatever its case", () => {
    const post = makePost({ body: "late again #HostelLore" });
    expect(matchesFeed(post, { hashtag: "hostellore" })).toBe(true);
    expect(matchesFeed(post, { hashtag: "#HostelLore" })).toBe(true);
    expect(matchesFeed(post, { hashtag: "hostel" })).toBe(false);
  });

  it("follows the anonymous and named filters", () => {
    const confession = makePost({ type: "CONFESSION" });
    expect(matchesFeed(confession, { visibility: "public" })).toBe(false);
    expect(matchesFeed(confession, { visibility: "anonymous" })).toBe(true);
    expect(matchesFeed(makePost(), { visibility: "anonymous" })).toBe(false);
  });
});

describe("feed changes", () => {
  it("tells mounted feeds when a post is added, confirmed or reverted", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToFeedChanges(listener);
    const before = getFeedChangeVersion();

    optimisticAddPost(makePost({ id: "temp_1" }));
    expect(pendingIds()).toContain("temp_1");
    confirmOptimisticPost("temp_1", makePost({ id: "real_1" }));
    expect(pendingIds()).toContain("real_1");
    expect(pendingIds()).not.toContain("temp_1");
    revertOptimisticPost("real_1");
    expect(pendingIds()).not.toContain("real_1");

    expect(listener).toHaveBeenCalledTimes(3);
    expect(getFeedChangeVersion()).toBe(before + 3);
    unsubscribe();
    optimisticAddPost(makePost({ id: "temp_2" }));
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("drops a deleted post and can bring a hidden one back", () => {
    optimisticAddPost(makePost({ id: "gone" }));
    removePostFromFeeds("gone");
    expect(isRemovedFromFeeds("gone")).toBe(true);
    expect(pendingIds()).not.toContain("gone");
    restorePostToFeeds("gone");
    expect(isRemovedFromFeeds("gone")).toBe(false);
  });
});
