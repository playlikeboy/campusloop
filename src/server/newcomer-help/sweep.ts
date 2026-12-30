import "server-only";

import { type SQL, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { awardPoints } from "@/server/social/gamification-server";
import { cleanNotificationSnippet, createNotificationsForMany } from "@/server/notifications/notifications";
import {
  decideFirstReplyReward,
  FIRST_REPLY_POINTS,
  HELPER_ACTIVE_DAYS,
  HELPER_COOLDOWN_HOURS,
  isNewcomerHelpEnabled,
  NEWCOMER_POST_MAX_AGE_MINUTES,
  NEWCOMER_POST_MIN_AGE_MINUTES,
  NEWCOMER_POSTS_COUNT,
  type NewcomerPost,
  OFFICIAL_USERNAME,
  planNewcomerPings,
} from "./rules";

/**
 * Newcomer help, run from the 10-minute AI buddy cron next to the welcome
 * posts. Finds members' 1st or 2nd posts that nobody else has commented on
 * 20-180 min after posting and notifies up to 5 active classmates (or, for
 * members on the placeholder college, members with shared interests).
 * Tracked in newcomer_help_pings (drizzle/manual/0031). NEWCOMER_HELP_ENABLED=false stops it.
 */

const PLACEHOLDER_SLUG = "viewer-hub";
const POSTS_PER_RUN = 10;
const CANDIDATES_PER_POST = 25;

function rowsOf<T>(res: unknown): T[] {
  return Array.isArray(res) ? (res as T[]) : (((res as { rows?: T[] }).rows ?? []) as T[]);
}

function textArray(values: string[]): SQL {
  if (values.length === 0) return sql`array[]::text[]`;
  return sql`array[${sql.join(
    values.map((v) => sql`${v}`),
    sql`, `
  )}]::text[]`;
}

type PostRow = {
  id: string;
  author_id: string;
  title: string | null;
  body: string;
  institution_id: string;
  college_slug: string | null;
  interests: string[] | null;
};

type CandidateRow = { id: string; last_seen_at: string | null; interests: string[] | null };

export async function sweepNewcomerPosts({ dryRun = false } = {}) {
  if (!isNewcomerHelpEnabled()) return { paused: true, pinged: 0, planned: [] as { postId: string; helpers: number }[] };
  const db = getDb();

  const postRows = rowsOf<PostRow>(
    await db.execute(sql`
      select p.id, p.author_id, p.title, p.body, u.institution_id, i.slug as college_slug, u.interests
      from posts p
      join user_profiles u on u.id = p.author_id
      left join institutions i on i.id = u.institution_id
      left join communities c on c.id = p.community_id
      where p.status = 'PUBLISHED' and p.is_anonymous = false and p.is_seeded = false
        and p.type not in ('CONFESSION', 'ANONYMOUS') and p.repost_of_id is null
        and u.status = 'ACTIVE' and u.is_seeded = false and u.is_ai = false
        and u.username not in (${OFFICIAL_USERNAME}, 'sh20raj')
        and p.created_at < now() - make_interval(mins => ${NEWCOMER_POST_MIN_AGE_MINUTES})
        and p.created_at > now() - make_interval(mins => ${NEWCOMER_POST_MAX_AGE_MINUTES})
        and (c.id is null or c.privacy = 'PUBLIC')
        and (select count(*) from posts p2 where p2.author_id = p.author_id and p2.created_at < p.created_at) < ${NEWCOMER_POSTS_COUNT}
        and not exists (select 1 from comments cm where cm.post_id = p.id and cm.status <> 'DELETED'
                          and (cm.author_id is null or cm.author_id <> p.author_id))
        and not exists (select 1 from newcomer_help_pings h where h.post_id = p.id and h.kind = 'claim')
      order by p.created_at
      limit ${POSTS_PER_RUN}
    `)
  );
  if (postRows.length === 0) return { paused: false, pinged: 0, planned: [] };

  const newcomerPosts: NewcomerPost[] = [];
  for (const row of postRows) {
    const byInterest = !row.institution_id || row.college_slug === PLACEHOLDER_SLUG;
    const interests = Array.isArray(row.interests) ? row.interests.filter((x) => typeof x === "string") : [];
    // No college and no interests: ask members who commented recently, since
    // they are the ones most likely to reply.
    const recentCommenters = byInterest && interests.length === 0;
    const audience = recentCommenters
      ? sql`exists (select 1 from comments c where c.author_id = u.id and c.created_at > now() - interval '14 days')`
      : byInterest
        ? sql`u.interests ?| ${textArray(interests)}`
        : sql`u.institution_id = ${row.institution_id}`;
    const candidates = rowsOf<CandidateRow>(
      await db.execute(sql`
        select u.id, u.last_seen_at, u.interests
        from user_profiles u
        where u.status = 'ACTIVE' and u.is_seeded = false and u.is_ai = false and u.onboarding_completed = true
          and u.id <> ${row.author_id}
          and u.username <> ${OFFICIAL_USERNAME}
          and u.last_seen_at > now() - make_interval(days => ${HELPER_ACTIVE_DAYS})
          and ${audience}
          and not exists (select 1 from blocks b where (b.blocker_id = u.id and b.blocked_user_id = ${row.author_id})
                                                or (b.blocker_id = ${row.author_id} and b.blocked_user_id = u.id))
          and not exists (select 1 from newcomer_help_pings h where h.helper_id = u.id and h.kind = 'ping'
                            and h.created_at > now() - make_interval(hours => ${HELPER_COOLDOWN_HOURS}))
        order by u.last_seen_at desc
        limit ${CANDIDATES_PER_POST}
      `)
    );
    newcomerPosts.push({
      postId: row.id,
      authorId: row.author_id,
      authorInterests: interests,
      match: byInterest && !recentCommenters ? "interests" : "campus",
      candidates: candidates.map((c) => ({ id: c.id, lastSeenAt: c.last_seen_at, interests: c.interests })),
    });
  }

  const plans = planNewcomerPings(newcomerPosts);
  const planned = plans.map((p) => ({ postId: p.postId, helpers: p.helperIds.length }));
  if (dryRun) return { paused: false, pinged: 0, planned };

  let pinged = 0;
  for (const plan of plans) {
    const claimed = rowsOf(
      await db.execute(
        sql`insert into newcomer_help_pings (post_id, kind) values (${plan.postId}, 'claim') on conflict do nothing returning id`
      )
    );
    if (!claimed.length) continue;
    const post = postRows.find((r) => r.id === plan.postId);
    // Record the pings before sending, so a failed send never pings anyone twice.
    await db.execute(sql`
      insert into newcomer_help_pings (post_id, helper_id, kind)
      select ${plan.postId}, h, 'ping' from unnest(${textArray(plan.helperIds)}) as h
    `);
    pinged += await createNotificationsForMany({
      recipientIds: plan.helperIds,
      actorId: plan.authorId,
      type: "NEWCOMER_HELP",
      referenceId: plan.postId,
      previewText: cleanNotificationSnippet(post?.title || post?.body || "", 90),
    });
  }
  return { paused: false, pinged, planned };
}

/**
 * Loop Points for the first human reply on a newcomer's first post, at most
 * 3 a day per replier. Called in the background from the comment route.
 * Never throws.
 */
export async function rewardFirstNewcomerReply({
  postId,
  commentId,
  commenter,
  commentIsAnonymous,
  commentStatus,
}: {
  postId: string;
  commentId: string;
  commenter: { id: string; isAi?: boolean | null; isSeeded?: boolean | null };
  commentIsAnonymous: boolean;
  commentStatus: string;
}): Promise<{ rewarded: boolean; reason?: string }> {
  try {
    if (!isNewcomerHelpEnabled()) return { rewarded: false, reason: "paused" };
    if (commentIsAnonymous || commentStatus !== "PUBLISHED") return { rewarded: false, reason: "not eligible" };
    const db = getDb();
    const [row] = rowsOf<{
      author_id: string | null;
      is_anonymous: boolean;
      type: string;
      status: string;
      author_is_ai: boolean | null;
      author_is_seeded: boolean | null;
      prior_posts: number;
      other_human_comments: number;
      rewards_today: number;
    }>(
      await db.execute(sql`
        select p.author_id, p.is_anonymous, p.type, p.status,
          u.is_ai as author_is_ai, u.is_seeded as author_is_seeded,
          (select count(*)::int from posts p2 where p2.author_id = p.author_id and p2.created_at < p.created_at) as prior_posts,
          (select count(*)::int from comments c
             left join user_profiles cu on cu.id = c.author_id
             where c.post_id = p.id and c.id <> ${commentId} and c.status <> 'DELETED'
               and (c.author_id is null or (c.author_id <> p.author_id and cu.is_ai = false and cu.is_seeded = false))
          ) as other_human_comments,
          (select count(*)::int from newcomer_help_pings h
             where h.helper_id = ${commenter.id} and h.kind = 'reward'
               and h.created_at >= (date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')
          ) as rewards_today
        from posts p
        left join user_profiles u on u.id = p.author_id
        where p.id = ${postId}
      `)
    );
    if (!row) return { rewarded: false, reason: "post not found" };

    const decision = decideFirstReplyReward({
      commenter,
      post: { authorId: row.author_id, isAnonymous: row.is_anonymous, type: row.type, status: row.status },
      postAuthor: row.author_id ? { isAi: row.author_is_ai, isSeeded: row.author_is_seeded } : null,
      commentIsAnonymous,
      commentStatus,
      authorPriorPosts: row.prior_posts,
      otherHumanComments: row.other_human_comments,
      rewardsToday: row.rewards_today,
    });
    if (!decision.reward) return { rewarded: false, reason: decision.reason };

    const claimed = rowsOf(
      await db.execute(sql`
        insert into newcomer_help_pings (post_id, helper_id, kind) values (${postId}, ${commenter.id}, 'reward')
        on conflict do nothing returning id
      `)
    );
    if (!claimed.length) return { rewarded: false, reason: "already rewarded" };
    await awardPoints(commenter.id, FIRST_REPLY_POINTS, "WELCOME_NEWCOMER", {
      actorId: row.author_id ?? undefined,
      referenceId: postId,
      bypassCaps: true,
    });
    return { rewarded: true };
  } catch (error) {
    console.warn("[newcomer-help] reward failed:", error);
    return { rewarded: false, reason: "error" };
  }
}
