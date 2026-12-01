#!/usr/bin/env bun
/**
 * CampusLoop Bluesky MCP server (stdio).
 *
 * Register with Claude Code:
 *   claude mcp add bluesky -- bun /abs/path/to/campusloop/mcp/bluesky/src/index.ts
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { promote } from "./promote-core";
import { compose, getAgent, getChatAgent, myDid, postRef, toAtUri, uploadImageFromUrl, webUrl } from "./bsky";

const server = new McpServer({ name: "campusloop-bluesky", version: "0.1.0" });

type Shape = Record<string, z.ZodTypeAny>;

function tool<S extends Shape>(name: string, description: string, shape: S, run: (args: z.infer<z.ZodObject<S>>) => Promise<unknown>) {
  server.registerTool(name, { description, inputSchema: shape }, (async (args: z.infer<z.ZodObject<S>>) => {
    try {
      const result = await run(args);
      return { content: [{ type: "text" as const, text: typeof result === "string" ? result : JSON.stringify(result, null, 2) }] };
    } catch (error) {
      return { isError: true, content: [{ type: "text" as const, text: error instanceof Error ? error.message : String(error) }] };
    }
  }) as never);
}

const limit = z.number().int().min(1).max(100).optional().describe("Max items (1-100)");
const cursor = z.string().optional().describe("Pagination cursor from a previous call");
const actor = z.string().describe("Handle (alice.bsky.social) or DID");
const post = z.string().describe("Post at:// URI or https://bsky.app/profile/.../post/... URL");

/** Keeps responses small: the fields an agent actually needs from a post view. */
function slimPost(p: any) {
  return {
    uri: p.uri,
    cid: p.cid,
    url: webUrl(p.uri, p.author?.handle),
    author: p.author?.handle,
    text: p.record?.text,
    createdAt: p.record?.createdAt,
    likes: p.likeCount,
    reposts: p.repostCount,
    replies: p.replyCount,
    quotes: p.quoteCount,
    liked: Boolean(p.viewer?.like),
    reposted: Boolean(p.viewer?.repost),
  };
}
function slimActor(a: any) {
  return {
    did: a.did,
    handle: a.handle,
    name: a.displayName,
    description: a.description,
    followers: a.followersCount,
    following: a.followsCount,
    posts: a.postsCount,
    youFollow: Boolean(a.viewer?.following),
    followsYou: Boolean(a.viewer?.followedBy),
  };
}

// ── Account ──────────────────────────────────────────────────────────────
tool("whoami", "The logged-in account's profile and counts.", {}, async () => {
  const agent = await getAgent();
  return slimActor((await agent.getProfile({ actor: await myDid() })).data);
});

tool("get_profile", "Any account's profile.", { actor }, async ({ actor }) => {
  const agent = await getAgent();
  return slimActor((await agent.getProfile({ actor })).data);
});

tool(
  "update_profile",
  "Update the account's display name, bio, avatar or banner (image URLs).",
  {
    displayName: z.string().max(64).optional(),
    description: z.string().max(256).optional(),
    avatarUrl: z.string().url().optional(),
    bannerUrl: z.string().url().optional(),
  },
  async ({ displayName, description, avatarUrl, bannerUrl }) => {
    const agent = await getAgent();
    const avatar = avatarUrl ? await uploadImageFromUrl(avatarUrl) : null;
    const banner = bannerUrl ? await uploadImageFromUrl(bannerUrl) : null;
    await agent.upsertProfile((old) => ({
      ...old,
      ...(displayName !== undefined && { displayName }),
      ...(description !== undefined && { description }),
      ...(avatar && { avatar: avatar.blob as never }),
      ...(banner && { banner: banner.blob as never }),
    }));
    return "Profile updated.";
  }
);

// ── Posting ──────────────────────────────────────────────────────────────
tool(
  "create_post",
  "Publish a post (max 300 characters). Links, @mentions and #hashtags become clickable. Optional reply, quote, link card or up to 4 images.",
  {
    text: z.string().min(1),
    replyTo: post.optional(),
    quote: post.optional(),
    linkCard: z.string().url().optional().describe("URL to show as a preview card"),
    imageUrls: z.array(z.string().url()).max(4).optional(),
    imageAlts: z.array(z.string()).max(4).optional(),
    langs: z.array(z.string()).optional().describe('Language codes, default ["en"]'),
  },
  async (args) => compose(args)
);

tool(
  "create_thread",
  "Publish a thread: each item becomes a reply to the one before. A link card can go on the first post.",
  { posts: z.array(z.string().min(1)).min(2).max(10), linkCard: z.string().url().optional() },
  async ({ posts, linkCard }) => {
    const out = [];
    let parent: string | undefined;
    for (const [i, text] of posts.entries()) {
      const res = await compose({ text, replyTo: parent, linkCard: i === 0 ? linkCard : undefined });
      out.push(res.url);
      parent = res.uri;
    }
    return out;
  }
);

tool("delete_post", "Delete one of your own posts.", { post }, async ({ post }) => {
  const agent = await getAgent();
  await agent.deletePost(await toAtUri(post));
  return "Deleted.";
});

tool("like", "Like a post.", { post }, async ({ post }) => {
  const agent = await getAgent();
  const ref = await postRef(post);
  return (await agent.like(ref.uri, ref.cid)).uri;
});

tool("unlike", "Remove your like from a post.", { post }, async ({ post }) => {
  const agent = await getAgent();
  const view = (await agent.getPosts({ uris: [await toAtUri(post)] })).data.posts[0];
  if (!view?.viewer?.like) return "Not liked.";
  await agent.deleteLike(view.viewer.like);
  return "Unliked.";
});

tool("repost", "Repost a post.", { post }, async ({ post }) => {
  const agent = await getAgent();
  const ref = await postRef(post);
  return (await agent.repost(ref.uri, ref.cid)).uri;
});

tool("unrepost", "Undo a repost.", { post }, async ({ post }) => {
  const agent = await getAgent();
  const view = (await agent.getPosts({ uris: [await toAtUri(post)] })).data.posts[0];
  if (!view?.viewer?.repost) return "Not reposted.";
  await agent.deleteRepost(view.viewer.repost);
  return "Repost removed.";
});

// ── Reading ──────────────────────────────────────────────────────────────
tool("get_timeline", "Your home timeline.", { limit, cursor }, async ({ limit, cursor }) => {
  const agent = await getAgent();
  const res = await agent.getTimeline({ limit: limit ?? 30, cursor });
  return { cursor: res.data.cursor, posts: res.data.feed.map((f) => slimPost(f.post)) };
});

tool(
  "get_author_feed",
  "Posts by one account.",
  { actor, limit, cursor, filter: z.enum(["posts_with_replies", "posts_no_replies", "posts_with_media", "posts_and_author_threads"]).optional() },
  async ({ actor, limit, cursor, filter }) => {
    const agent = await getAgent();
    const res = await agent.getAuthorFeed({ actor, limit: limit ?? 30, cursor, filter });
    return { cursor: res.data.cursor, posts: res.data.feed.map((f) => slimPost(f.post)) };
  }
);

tool("get_post_thread", "A post with its replies.", { post, depth: z.number().int().min(0).max(10).optional() }, async ({ post, depth }) => {
  const agent = await getAgent();
  const res = await agent.getPostThread({ uri: await toAtUri(post), depth: depth ?? 3 });
  const walk = (node: any): any =>
    node?.post ? { ...slimPost(node.post), replies: (node.replies ?? []).map(walk) } : { blocked: true };
  return walk(res.data.thread);
});

tool("get_posts", "Fetch up to 25 posts by URI or URL, with their counts.", { posts: z.array(z.string()).min(1).max(25) }, async ({ posts }) => {
  const agent = await getAgent();
  const uris = await Promise.all(posts.map(toAtUri));
  return (await agent.getPosts({ uris })).data.posts.map(slimPost);
});

tool("get_likes", "Who liked a post.", { post, limit, cursor }, async ({ post, limit, cursor }) => {
  const agent = await getAgent();
  const res = await agent.getLikes({ uri: await toAtUri(post), limit: limit ?? 50, cursor });
  return { cursor: res.data.cursor, actors: res.data.likes.map((l) => slimActor(l.actor)) };
});

tool("get_reposted_by", "Who reposted a post.", { post, limit, cursor }, async ({ post, limit, cursor }) => {
  const agent = await getAgent();
  const res = await agent.getRepostedBy({ uri: await toAtUri(post), limit: limit ?? 50, cursor });
  return { cursor: res.data.cursor, actors: res.data.repostedBy.map(slimActor) };
});

tool("get_quotes", "Posts that quote a post.", { post, limit, cursor }, async ({ post, limit, cursor }) => {
  const agent = await getAgent();
  const res = await agent.app.bsky.feed.getQuotes({ uri: await toAtUri(post), limit: limit ?? 50, cursor });
  return { cursor: res.data.cursor, posts: res.data.posts.map(slimPost) };
});

tool(
  "search_posts",
  "Search public posts. Supports Bluesky syntax like from:handle, #tag, lang:en.",
  { q: z.string(), sort: z.enum(["top", "latest"]).optional(), limit, cursor, since: z.string().optional().describe("ISO date") },
  async ({ q, sort, limit, cursor, since }) => {
    const agent = await getAgent();
    const res = await agent.app.bsky.feed.searchPosts({ q, sort, limit: limit ?? 25, cursor, since });
    return { cursor: res.data.cursor, hits: res.data.hitsTotal, posts: res.data.posts.map(slimPost) };
  }
);

tool("search_users", "Search accounts by name, handle or bio.", { q: z.string(), limit, cursor }, async ({ q, limit, cursor }) => {
  const agent = await getAgent();
  const res = await agent.searchActors({ q, limit: limit ?? 25, cursor });
  return { cursor: res.data.cursor, actors: res.data.actors.map(slimActor) };
});

tool("get_feed", "Read a custom feed by its at:// feed generator URI.", { feed: z.string(), limit, cursor }, async ({ feed, limit, cursor }) => {
  const agent = await getAgent();
  const res = await agent.app.bsky.feed.getFeed({ feed, limit: limit ?? 30, cursor });
  return { cursor: res.data.cursor, posts: res.data.feed.map((f) => slimPost(f.post)) };
});

tool("search_feeds", "Find custom feeds by keyword (e.g. 'students', 'india').", { q: z.string(), limit }, async ({ q, limit }) => {
  const agent = await getAgent();
  const res = await agent.app.bsky.unspecced.getPopularFeedGenerators({ query: q, limit: limit ?? 20 });
  return res.data.feeds.map((f) => ({ uri: f.uri, name: f.displayName, description: f.description, likes: f.likeCount }));
});

tool("get_trending_topics", "Topics trending on Bluesky right now.", {}, async () => {
  const agent = await getAgent();
  const res = await agent.app.bsky.unspecced.getTrendingTopics({});
  return res.data;
});

// ── Social graph ─────────────────────────────────────────────────────────
tool("follow", "Follow an account.", { actor }, async ({ actor }) => {
  const agent = await getAgent();
  const { did } = (await agent.getProfile({ actor })).data;
  return (await agent.follow(did)).uri;
});

tool("unfollow", "Unfollow an account.", { actor }, async ({ actor }) => {
  const agent = await getAgent();
  const prof = (await agent.getProfile({ actor })).data;
  if (!prof.viewer?.following) return "Not following.";
  await agent.deleteFollow(prof.viewer.following);
  return "Unfollowed.";
});

tool("get_followers", "An account's followers (default: you).", { actor: actor.optional(), limit, cursor }, async ({ actor, limit, cursor }) => {
  const agent = await getAgent();
  const res = await agent.getFollowers({ actor: actor ?? (await myDid()), limit: limit ?? 50, cursor });
  return { cursor: res.data.cursor, actors: res.data.followers.map(slimActor) };
});

tool("get_follows", "Accounts someone follows (default: you).", { actor: actor.optional(), limit, cursor }, async ({ actor, limit, cursor }) => {
  const agent = await getAgent();
  const res = await agent.getFollows({ actor: actor ?? (await myDid()), limit: limit ?? 50, cursor });
  return { cursor: res.data.cursor, actors: res.data.follows.map(slimActor) };
});

tool("get_suggested_follows", "Accounts similar to a given account, or general suggestions.", { actor: actor.optional(), limit }, async ({ actor, limit }) => {
  const agent = await getAgent();
  if (actor) {
    const res = await agent.app.bsky.graph.getSuggestedFollowsByActor({ actor });
    return res.data.suggestions.map(slimActor);
  }
  const res = await agent.getSuggestions({ limit: limit ?? 25 });
  return res.data.actors.map(slimActor);
});

tool("mute", "Mute an account.", { actor }, async ({ actor }) => {
  const agent = await getAgent();
  await agent.mute(actor);
  return "Muted.";
});

tool("unmute", "Unmute an account.", { actor }, async ({ actor }) => {
  const agent = await getAgent();
  await agent.unmute(actor);
  return "Unmuted.";
});

tool("block", "Block an account.", { actor }, async ({ actor }) => {
  const agent = await getAgent();
  const { did } = (await agent.getProfile({ actor })).data;
  const res = await agent.app.bsky.graph.block.create({ repo: await myDid() }, { subject: did, createdAt: new Date().toISOString() });
  return res.uri;
});

tool("unblock", "Unblock an account.", { actor }, async ({ actor }) => {
  const agent = await getAgent();
  const prof = (await agent.getProfile({ actor })).data;
  const blockUri = prof.viewer?.blocking;
  if (!blockUri) return "Not blocked.";
  const rkey = blockUri.split("/").pop() as string;
  await agent.app.bsky.graph.block.delete({ repo: await myDid(), rkey });
  return "Unblocked.";
});

// ── Lists ────────────────────────────────────────────────────────────────
tool(
  "create_list",
  "Create a curated list (e.g. 'Indian college clubs') or a moderation list.",
  { name: z.string().max(64), description: z.string().max(300).optional(), purpose: z.enum(["curate", "moderation"]).optional() },
  async ({ name, description, purpose }) => {
    const agent = await getAgent();
    const res = await agent.app.bsky.graph.list.create(
      { repo: await myDid() },
      {
        name,
        description,
        purpose: purpose === "moderation" ? "app.bsky.graph.defs#modlist" : "app.bsky.graph.defs#curatelist",
        createdAt: new Date().toISOString(),
      }
    );
    return res.uri;
  }
);

tool("add_to_list", "Add an account to one of your lists.", { list: z.string().describe("List at:// URI"), actor }, async ({ list, actor }) => {
  const agent = await getAgent();
  const { did } = (await agent.getProfile({ actor })).data;
  const res = await agent.app.bsky.graph.listitem.create({ repo: await myDid() }, { list, subject: did, createdAt: new Date().toISOString() });
  return res.uri;
});

tool("get_lists", "Lists created by an account (default: you).", { actor: actor.optional() }, async ({ actor }) => {
  const agent = await getAgent();
  const res = await agent.app.bsky.graph.getLists({ actor: actor ?? (await myDid()) });
  return res.data.lists.map((l) => ({ uri: l.uri, name: l.name, purpose: l.purpose, items: l.listItemCount }));
});

// ── Notifications ────────────────────────────────────────────────────────
tool(
  "get_notifications",
  "Your notifications: likes, reposts, follows, mentions, replies, quotes.",
  { limit, cursor, unreadOnly: z.boolean().optional() },
  async ({ limit, cursor, unreadOnly }) => {
    const agent = await getAgent();
    const res = await agent.listNotifications({ limit: limit ?? 40, cursor });
    const items = res.data.notifications
      .filter((n) => !unreadOnly || !n.isRead)
      .map((n) => ({
        reason: n.reason,
        from: n.author.handle,
        uri: n.uri,
        text: (n.record as { text?: string })?.text,
        subject: n.reasonSubject,
        read: n.isRead,
        at: n.indexedAt,
      }));
    return { cursor: res.data.cursor, notifications: items };
  }
);

tool("count_unread_notifications", "Number of unread notifications.", {}, async () => {
  const agent = await getAgent();
  return (await agent.countUnreadNotifications()).data.count;
});

tool("mark_notifications_read", "Mark all notifications as read.", {}, async () => {
  const agent = await getAgent();
  await agent.updateSeenNotifications();
  return "Marked read.";
});

// ── Direct messages ──────────────────────────────────────────────────────
tool("list_conversations", "Your DM conversations.", { limit, cursor }, async ({ limit, cursor }) => {
  const chat = await getChatAgent();
  const res = await chat.chat.bsky.convo.listConvos({ limit: limit ?? 30, cursor });
  return {
    cursor: res.data.cursor,
    convos: res.data.convos.map((c) => ({
      id: c.id,
      members: c.members.map((m) => m.handle),
      unread: c.unreadCount,
      last: (c.lastMessage as { text?: string } | undefined)?.text,
    })),
  };
});

tool("get_messages", "Messages in one DM conversation.", { convoId: z.string(), limit, cursor }, async ({ convoId, limit, cursor }) => {
  const chat = await getChatAgent();
  const res = await chat.chat.bsky.convo.getMessages({ convoId, limit: limit ?? 30, cursor });
  return {
    cursor: res.data.cursor,
    messages: res.data.messages.map((m: any) => ({ id: m.id, from: m.sender?.did, text: m.text, at: m.sentAt })),
  };
});

tool(
  "send_dm",
  "Send a direct message to an account (only works if they accept DMs from you). Use for replies to people who wrote first, not cold outreach.",
  { actor, text: z.string().min(1).max(1000) },
  async ({ actor, text }) => {
    const agent = await getAgent();
    const chat = await getChatAgent();
    const { did } = (await agent.getProfile({ actor })).data;
    const convo = await chat.chat.bsky.convo.getConvoForMembers({ members: [did] });
    const res = await chat.chat.bsky.convo.sendMessage({ convoId: convo.data.convo.id, message: { text } });
    return { convoId: convo.data.convo.id, messageId: res.data.id };
  }
);

// ── Growth helpers ───────────────────────────────────────────────────────
tool(
  "post_stats",
  "Engagement on your recent posts, best first.",
  { limit },
  async ({ limit }) => {
    const agent = await getAgent();
    const res = await agent.getAuthorFeed({ actor: await myDid(), limit: limit ?? 50, filter: "posts_no_replies" });
    return res.data.feed
      .map((f) => slimPost(f.post))
      .sort((a, b) => (b.likes ?? 0) + (b.reposts ?? 0) * 2 + (b.replies ?? 0) - ((a.likes ?? 0) + (a.reposts ?? 0) * 2 + (a.replies ?? 0)));
  }
);

tool(
  "run_promoter",
  "Run the scheduled CampusLoop promoter once: thank people who engaged, follow back new followers, and share one CampusLoop page. dryRun shows what it would do.",
  { dryRun: z.boolean().optional(), kind: z.enum(["articles", "events", "games", "colleges", "academics", "season"]).optional() },
  async ({ dryRun, kind }) => promote({ dryRun: dryRun ?? true, kind })
);

await server.connect(new StdioServerTransport());
