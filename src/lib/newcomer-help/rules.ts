/**
 * Newcomer help: rules shared by the cron sweep, the comment route and the
 * tests. Nothing here touches the network or the database.
 *
 * A member's 1st or 2nd post that no one else has commented on after 20 min
 * pings up to 5 active classmates ("Help out a newcomer: ..."). The first
 * human reply on a member's first post earns the replier Loop Points.
 */

/** Posts become eligible this many minutes after they go up... */
export const NEWCOMER_POST_MIN_AGE_MINUTES = 20;
/** ...and stop being eligible after this many. */
export const NEWCOMER_POST_MAX_AGE_MINUTES = 180;
/** Only the author's first N posts count as a newcomer's post. */
export const NEWCOMER_POSTS_COUNT = 2;
/** Helpers notified per post. */
export const HELPERS_PER_POST = 5;
/** Pings sent across all posts in one cron run. */
export const PINGS_PER_RUN = 15;
/** A helper gets at most one ping in this window. */
export const HELPER_COOLDOWN_HOURS = 24;
/** A helper must have been seen this recently. */
export const HELPER_ACTIVE_DAYS = 7;
/** Loop Points for the first human reply on a newcomer's first post. */
export const FIRST_REPLY_POINTS = 10;
/** Rewards one replier can earn per IST day. */
export const FIRST_REPLY_REWARDS_PER_DAY = 3;

/** Hashtag on @campusloop's welcome posts (src/lib/welcome-dms/messages.ts). */
export const WELCOME_POST_TAG = "#NewOnCampusLoop";
export const OFFICIAL_USERNAME = "campusloop";
export const WELCOME_REPLY_TEXT = "Welcome! 👋";

export function isNewcomerHelpEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.NEWCOMER_HELP_ENABLED !== "false";
}

/** True for @campusloop's welcome posts, which get the one-tap "Say hi" button. */
export function isWelcomePost(post: {
  body?: string | null;
  isAnonymous?: boolean | null;
  author?: { username?: string | null } | null;
}): boolean {
  if (post.isAnonymous) return false;
  if (post.author?.username?.toLowerCase() !== OFFICIAL_USERNAME) return false;
  return (post.body ?? "").toLowerCase().includes(WELCOME_POST_TAG.toLowerCase());
}

export interface HelperCandidate {
  id: string;
  lastSeenAt: Date | string | null;
  interests?: string[] | null;
}

export interface NewcomerPost {
  postId: string;
  authorId: string;
  /** Author's interests; used to rank helpers when matching by interest. */
  authorInterests?: string[] | null;
  /** "campus": same college. "interests": author is on the placeholder college. */
  match: "campus" | "interests";
  candidates: HelperCandidate[];
}

export interface PingPlan {
  postId: string;
  authorId: string;
  helperIds: string[];
}

function sharedInterests(a: string[] | null | undefined, b: string[] | null | undefined): number {
  if (!a?.length || !b?.length) return 0;
  const set = new Set(a.map((x) => x.toLowerCase()));
  return b.filter((x) => set.has(x.toLowerCase())).length;
}

function seenAt(c: HelperCandidate): number {
  if (!c.lastSeenAt) return 0;
  const t = new Date(c.lastSeenAt).getTime();
  return Number.isFinite(t) ? t : 0;
}

/**
 * Picks helpers for each post, in order. A helper is skipped if they are the
 * author, blocked either way with the author, pinged in the last 24 h,
 * inactive for 7+ days, or already picked for another post in this run.
 * At most {@link HELPERS_PER_POST} per post and {@link PINGS_PER_RUN} in all.
 * Posts that get nobody are left out, so a later run can try them again.
 */
export function planNewcomerPings(
  posts: NewcomerPost[],
  {
    recentlyPinged = new Set<string>(),
    blockedPairs = new Set<string>(),
    now = new Date(),
    perPost = HELPERS_PER_POST,
    perRun = PINGS_PER_RUN,
  }: {
    recentlyPinged?: Set<string>;
    /** Keys `${a}:${b}` for each block, either direction. */
    blockedPairs?: Set<string>;
    now?: Date;
    perPost?: number;
    perRun?: number;
  } = {}
): PingPlan[] {
  const activeSince = now.getTime() - HELPER_ACTIVE_DAYS * 86_400_000;
  const used = new Set<string>(recentlyPinged);
  const plans: PingPlan[] = [];
  let budget = perRun;

  for (const post of posts) {
    if (budget <= 0) break;
    const ranked = post.candidates
      .filter(
        (c) =>
          c.id !== post.authorId &&
          !used.has(c.id) &&
          !blockedPairs.has(`${c.id}:${post.authorId}`) &&
          !blockedPairs.has(`${post.authorId}:${c.id}`) &&
          seenAt(c) >= activeSince
      )
      .map((c) => ({ c, shared: sharedInterests(post.authorInterests, c.interests) }))
      .filter(({ shared }) => post.match === "campus" || shared > 0)
      .sort((x, y) => y.shared - x.shared || seenAt(y.c) - seenAt(x.c));

    const helperIds: string[] = [];
    for (const { c } of ranked) {
      if (helperIds.length >= Math.min(perPost, budget)) break;
      if (used.has(c.id)) continue;
      used.add(c.id);
      helperIds.push(c.id);
    }
    if (helperIds.length === 0) continue;
    budget -= helperIds.length;
    plans.push({ postId: post.postId, authorId: post.authorId, helperIds });
  }
  return plans;
}

export type FirstReplyDecision = { reward: true } | { reward: false; reason: string };

/**
 * Whether a new comment earns the "first human reply on a newcomer's first
 * post" points. Pure: the caller supplies the counts.
 */
export function decideFirstReplyReward(input: {
  commenter: { id: string; isAi?: boolean | null; isSeeded?: boolean | null };
  post: { authorId: string | null; isAnonymous?: boolean | null; type?: string | null; status?: string | null };
  postAuthor: { isAi?: boolean | null; isSeeded?: boolean | null } | null;
  commentIsAnonymous: boolean;
  commentStatus: string;
  /** Posts the author made before this one, any status. */
  authorPriorPosts: number;
  /** Human comments on this post by anyone but its author, not counting this one. */
  otherHumanComments: number;
  /** Rewards this commenter already got today. */
  rewardsToday: number;
}): FirstReplyDecision {
  const { commenter, post, postAuthor } = input;
  if (input.commentStatus !== "PUBLISHED") return { reward: false, reason: "comment not published" };
  if (input.commentIsAnonymous) return { reward: false, reason: "anonymous comment" };
  if (commenter.isAi || commenter.isSeeded) return { reward: false, reason: "commenter is not a real member" };
  if (!post.authorId || post.authorId === commenter.id) return { reward: false, reason: "own post" };
  if (post.isAnonymous || post.type === "CONFESSION" || post.type === "ANONYMOUS") {
    return { reward: false, reason: "anonymous post" };
  }
  if (!postAuthor || postAuthor.isAi || postAuthor.isSeeded) return { reward: false, reason: "author is not a real member" };
  if (input.authorPriorPosts > 0) return { reward: false, reason: "not the author's first post" };
  if (input.otherHumanComments > 0) return { reward: false, reason: "not the first reply" };
  if (input.rewardsToday >= FIRST_REPLY_REWARDS_PER_DAY) return { reward: false, reason: "daily cap reached" };
  return { reward: true };
}
