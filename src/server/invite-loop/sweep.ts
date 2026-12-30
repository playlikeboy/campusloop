import "server-only";

import { type SQL, sql } from "drizzle-orm";
import { ACHIEVEMENTS_BY_KEY } from "@/config/play";
import { LP_ACTION_REWARDS } from "@/config/gamification";
import { getDb } from "@/server/db";
import { playAchievements, posts } from "@/server/db/schema";
import { awardPoints } from "@/server/social/gamification-server";
import { createNotification, notifyMentions } from "@/server/notifications/notifications";
import { istDateString, weekKey } from "@/lib/play/week";
import { firstName } from "@/lib/welcome-dms/messages";
import {
  APPLAUSE_POSTS_PER_RUN,
  APPLAUSE_WINDOW_DAYS,
  buildApplausePost,
  buildMilestonePost,
  buildWeeklyShoutout,
  connectorTiersFor,
  isInviteLoopEnabled,
  isWeeklyShoutoutTime,
  JOIN_NOTICES_PER_RUN,
  joinNoticeText,
  MILESTONE_LOOKBACK_DAYS,
  MILESTONE_POSTS_PER_RUN,
  MILESTONE_TOP_INVITERS,
  OFFICIAL_USERNAME,
  pickMilestone,
  PLACEHOLDER_SLUG,
  planApplause,
  WEEKLY_TOP,
} from "@/lib/invite-loop/rules";

/**
 * The invite loop, run from the 10-minute AI buddy cron next to the welcome
 * posts. Each step is claimed in invite_loop_events (drizzle/manual/0033), so
 * it happens once however often the cron runs:
 *
 * 1. Connector badges (play_achievements, keys connector_1/3/10) and their
 *    Loop Points for every inviter who reached a tier.
 * 2. "Riya joined from your link 🎉 +50 LP" to the inviter, once per credited join.
 * 3. One public applause post from @campusloop per inviter per IST day, tagging
 *    the inviter and the people they brought. Joins after that day's post wait
 *    for the next day and go into one combined post.
 * 4. A celebration when a real college crosses 5/10/25/50/100/250 real members.
 * 5. "Top connectors this week" on Sunday evening (IST), skipped when nobody invited.
 *
 * Only credited invites count (referral_credits kind JOIN, which already ran
 * the anti-abuse checks), and only real members (not seeded, not AI, ACTIVE)
 * are counted or tagged. Blocks with @campusloop or between inviter and new
 * member keep people out of posts. INVITE_APPLAUSE_ENABLED=false stops all of it.
 */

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

/** SQL for "profile alias `u` is a real, active member". */
function real(alias: string): SQL {
  const a = sql.raw(alias);
  return sql`${a}.status = 'ACTIVE' and ${a}.is_seeded = false and ${a}.is_ai = false`;
}

/** SQL for "no block either way between profile ids a and b". */
function notBlocked(a: SQL, b: SQL): SQL {
  return sql`not exists (select 1 from blocks bl where (bl.blocker_id = ${a} and bl.blocked_user_id = ${b})
                                                 or (bl.blocker_id = ${b} and bl.blocked_user_id = ${a}))`;
}

/** Credited, real invites: referral_credits JOIN rows whose new member is a real member who finished onboarding. */
const CREDITED = sql`
  referral_credits rc
  join user_profiles inv on inv.id = rc.invited_id
    and inv.status = 'ACTIVE' and inv.is_seeded = false and inv.is_ai = false and inv.onboarding_completed = true
`;

type Official = { id: string; institution_id: string };

export type InviteLoopPlan = {
  badges: { username: string; badge: string }[];
  notices: { inviter: string; invited: string; text: string }[];
  applause: { inviter: string; body: string }[];
  milestones: { college: string; milestone: number; body: string }[];
  weekly: string | null;
};

const emptyPlan = (): InviteLoopPlan => ({ badges: [], notices: [], applause: [], milestones: [], weekly: null });

export async function sweepInviteLoop({ dryRun = false, now = new Date() } = {}) {
  if (!isInviteLoopEnabled()) return { paused: true, posted: 0, notified: 0, plan: emptyPlan() };
  const db = getDb();
  const [official] = rowsOf<Official>(
    await db.execute(sql`select id, institution_id from user_profiles where username = ${OFFICIAL_USERNAME} and status = 'ACTIVE'`)
  );
  if (!official) return { paused: false, posted: 0, notified: 0, plan: emptyPlan() };

  const plan = emptyPlan();
  let posted = 0;
  let notified = 0;

  const freshTiers = await awardConnectorBadges(dryRun, plan);
  notified += await sendJoinNotices(dryRun, plan, freshTiers);
  posted += await postApplause(official, dryRun, plan, freshTiers, now);
  posted += await postMilestones(official, dryRun, plan);
  posted += await postWeekly(official, dryRun, plan, now);
  return { paused: false, posted, notified, plan };
}

/* ------------------------------------------------------------------ */

async function awardConnectorBadges(dryRun: boolean, plan: InviteLoopPlan): Promise<Map<string, string>> {
  const db = getDb();
  const inviters = rowsOf<{ id: string; username: string; invites: number; badges: string[] | null }>(
    await db.execute(sql`
      select u.id, u.username, count(*)::int as invites,
        (select array_agg(pa.achievement_key) from play_achievements pa
          where pa.profile_id = u.id and pa.achievement_key like 'connector_%') as badges
      from ${CREDITED}
      join user_profiles u on u.id = rc.inviter_id and ${real("u")}
      where rc.kind = 'JOIN'
      group by u.id, u.username
    `)
  );

  const fresh = new Map<string, string>();
  for (const inviter of inviters) {
    const have = new Set(inviter.badges ?? []);
    const missing = connectorTiersFor(inviter.invites).filter((t) => !have.has(t.key));
    if (!missing.length) continue;
    for (const tier of missing) plan.badges.push({ username: inviter.username, badge: tier.title });
    if (dryRun) {
      fresh.set(inviter.id, missing[missing.length - 1].title);
      continue;
    }
    const inserted = await db
      .insert(playAchievements)
      .values(
        missing.map((t) => ({
          profileId: inviter.id,
          achievementKey: t.key,
          context: "",
          pointsAwarded: ACHIEVEMENTS_BY_KEY[t.key]?.lp ?? 0,
        }))
      )
      .onConflictDoNothing()
      .returning({ id: playAchievements.id, key: playAchievements.achievementKey });
    for (const row of inserted) {
      const def = ACHIEVEMENTS_BY_KEY[row.key];
      if (!def) continue;
      await awardPoints(inviter.id, def.lp, "CONNECTOR_BADGE", { referenceId: row.id, bypassCaps: true }).catch((error) => {
        console.error("[invite-loop] badge points failed:", error);
      });
      fresh.set(inviter.id, def.title);
    }
  }
  return fresh;
}

/* ------------------------------------------------------------------ */

type JoinRow = {
  inviter_id: string;
  inviter_username: string;
  invited_id: string;
  invited_username: string;
  invited_name: string;
};

async function sendJoinNotices(dryRun: boolean, plan: InviteLoopPlan, freshTiers: Map<string, string>): Promise<number> {
  const db = getDb();
  const rows = rowsOf<JoinRow>(
    await db.execute(sql`
      select rc.inviter_id, u.username as inviter_username, rc.invited_id,
        inv.username as invited_username, inv.display_name as invited_name
      from ${CREDITED}
      join user_profiles u on u.id = rc.inviter_id and ${real("u")}
      where rc.kind = 'JOIN'
        and rc.created_at > now() - make_interval(days => ${APPLAUSE_WINDOW_DAYS})
        and not exists (select 1 from invite_loop_events e where e.kind = 'join' and e.subject_id = rc.invited_id)
      order by rc.created_at
      limit ${JOIN_NOTICES_PER_RUN}
    `)
  );

  let sent = 0;
  const points = LP_ACTION_REWARDS.REFERRAL_SIGNUP;
  for (const row of rows) {
    const name = firstName(row.invited_name ?? "");
    const text = joinNoticeText(name === "there" ? `@${row.invited_username}` : name, points, freshTiers.get(row.inviter_id));
    plan.notices.push({ inviter: row.inviter_username, invited: row.invited_username, text });
    if (dryRun) continue;
    const claimed = rowsOf(
      await db.execute(sql`
        insert into invite_loop_events (kind, subject_id, actor_id) values ('join', ${row.invited_id}, ${row.inviter_id})
        on conflict do nothing returning id
      `)
    );
    if (!claimed.length) continue;
    // createNotification drops it when either has blocked the other.
    const ok = await createNotification({
      userId: row.inviter_id,
      actorId: row.invited_id,
      type: "INVITE_JOINED",
      referenceId: `/${row.invited_username}`,
      previewText: text,
    });
    if (ok) sent += 1;
  }
  return sent;
}

/* ------------------------------------------------------------------ */

type PersonRow = { id: string; username: string; institution_id: string | null; college_slug: string | null };

async function postApplause(
  official: Official,
  dryRun: boolean,
  plan: InviteLoopPlan,
  freshTiers: Map<string, string>,
  now: Date
): Promise<number> {
  const db = getDb();
  const today = istDateString(now);

  const pending = rowsOf<{ inviter_id: string; invited_id: string }>(
    await db.execute(sql`
      select e.actor_id as inviter_id, e.subject_id as invited_id from invite_loop_events e
      where e.kind = 'join' and e.post_id is null and e.created_at > now() - make_interval(days => ${APPLAUSE_WINDOW_DAYS})
      order by e.created_at
    `)
  ).map((r) => ({ inviterId: r.inviter_id, invitedId: r.invited_id }));
  // In a dry run nothing was claimed above, so the joins we would have claimed count as pending.
  if (dryRun) {
    const people = await peopleByUsername(plan.notices.flatMap((n) => [n.inviter, n.invited]));
    for (const n of plan.notices) {
      const inviter = people.get(n.inviter);
      const invited = people.get(n.invited);
      if (inviter && invited) pending.push({ inviterId: inviter.id, invitedId: invited.id });
    }
  }
  if (!pending.length) return 0;

  const applauded = new Set(
    rowsOf<{ subject_id: string }>(
      await db.execute(sql`select subject_id from invite_loop_events where kind = 'applause' and context = ${today}`)
    ).map((r) => r.subject_id)
  );

  let count = 0;
  for (const group of planApplause(pending, applauded, APPLAUSE_POSTS_PER_RUN)) {
    const [inviter] = rowsOf<PersonRow & { invites: number; blocked: boolean }>(
      await db.execute(sql`
        select u.id, u.username, u.institution_id, i.slug as college_slug,
          (select count(*)::int from ${CREDITED} where rc.kind = 'JOIN' and rc.inviter_id = u.id) as invites,
          not ${notBlocked(sql`u.id`, sql`${official.id}`)} as blocked
        from user_profiles u left join institutions i on i.id = u.institution_id
        where u.id = ${group.inviterId} and ${real("u")}
      `)
    );
    // Newcomers who blocked (or were blocked by) @campusloop or the inviter are left out.
    const newcomers = inviter
      ? rowsOf<{ id: string; username: string }>(
          await db.execute(sql`
            select u.id, u.username from user_profiles u
            where u.id = any(${textArray(group.invitedIds)}) and ${real("u")}
              and ${notBlocked(sql`u.id`, sql`${official.id}`)}
              and ${notBlocked(sql`u.id`, sql`${inviter.id}`)}
          `)
        )
      : [];

    if (!inviter || inviter.blocked || !newcomers.length) {
      if (!dryRun) {
        await db.execute(sql`
          update invite_loop_events set post_id = 'skipped'
          where kind = 'join' and subject_id = any(${textArray(group.invitedIds)}) and post_id is null
        `);
      }
      continue;
    }

    const body = buildApplausePost({
      inviter: inviter.username,
      newcomers: newcomers.map((n) => n.username),
      total: inviter.invites,
      newTier: freshTiers.get(inviter.id) ?? null,
      seed: `${inviter.id}:${today}`,
    });
    plan.applause.push({ inviter: inviter.username, body });
    if (dryRun) continue;

    const claimed = rowsOf(
      await db.execute(sql`
        insert into invite_loop_events (kind, subject_id, context, actor_id) values ('applause', ${inviter.id}, ${today}, ${inviter.id})
        on conflict do nothing returning id
      `)
    );
    if (!claimed.length) continue;
    try {
      const postId = await officialPost(official, body, inviter);
      await db.execute(sql`update invite_loop_events set post_id = ${postId} where kind = 'applause' and subject_id = ${inviter.id} and context = ${today}`);
      await db.execute(sql`
        update invite_loop_events set post_id = ${postId}
        where kind = 'join' and subject_id = any(${textArray(group.invitedIds)}) and post_id is null
      `);
      await notifyMentions({ text: body, actorId: official.id, referenceId: postId });
      count += 1;
    } catch (error) {
      await db.execute(sql`delete from invite_loop_events where kind = 'applause' and subject_id = ${inviter.id} and context = ${today}`);
      console.error("[invite-loop] applause failed:", error);
    }
  }
  return count;
}

async function peopleByUsername(usernames: string[]): Promise<Map<string, { id: string }>> {
  if (!usernames.length) return new Map();
  const rows = rowsOf<{ id: string; username: string }>(
    await getDb().execute(sql`select id, username from user_profiles where username = any(${textArray(usernames)})`)
  );
  return new Map(rows.map((r) => [r.username, { id: r.id }]));
}

/** On the member's campus feed when they have a real college, otherwise India-wide. */
async function officialPost(official: Official, body: string, place: { institution_id: string | null; college_slug: string | null }) {
  const onCampus = Boolean(place.institution_id) && place.college_slug !== PLACEHOLDER_SLUG;
  const [post] = await getDb()
    .insert(posts)
    .values({
      authorId: official.id,
      institutionId: onCampus && place.institution_id ? place.institution_id : official.institution_id,
      type: "NORMAL",
      scope: onCampus ? "CAMPUS" : "INDIA",
      body,
      status: "PUBLISHED",
      isSeeded: false,
    })
    .returning({ id: posts.id });
  return post.id;
}

/* ------------------------------------------------------------------ */

async function postMilestones(official: Official, dryRun: boolean, plan: InviteLoopPlan): Promise<number> {
  const db = getDb();
  const colleges = rowsOf<{ id: string; name: string; slug: string; members: number; before: number; celebrated: string[] | null }>(
    await db.execute(sql`
      select i.id, i.name, i.slug,
        count(*)::int as members,
        count(*) filter (where u.created_at < now() - make_interval(days => ${MILESTONE_LOOKBACK_DAYS}))::int as before,
        (select array_agg(e.context) from invite_loop_events e where e.kind = 'milestone' and e.subject_id = i.id) as celebrated
      from institutions i
      join user_profiles u on u.institution_id = i.id and ${real("u")} and u.username <> ${OFFICIAL_USERNAME}
      where i.slug <> ${PLACEHOLDER_SLUG}
      group by i.id, i.name, i.slug
      having count(*) >= 5
    `)
  );

  let count = 0;
  for (const college of colleges) {
    if (plan.milestones.length >= MILESTONE_POSTS_PER_RUN) break;
    const milestone = pickMilestone(college.members, college.before, new Set((college.celebrated ?? []).map(Number)));
    if (!milestone) continue;

    const top = rowsOf<{ username: string }>(
      await db.execute(sql`
        select u.username from ${CREDITED}
        join user_profiles u on u.id = rc.inviter_id and ${real("u")}
        where rc.kind = 'JOIN' and u.institution_id = ${college.id}
          and ${notBlocked(sql`u.id`, sql`${official.id}`)}
        group by u.id, u.username
        order by count(*) desc, min(rc.created_at)
        limit ${MILESTONE_TOP_INVITERS}
      `)
    ).map((r) => r.username);

    const body = buildMilestonePost({
      collegeName: college.name,
      milestone,
      members: college.members,
      topInviters: top,
      seed: `${college.id}:${milestone}`,
    });
    plan.milestones.push({ college: college.name, milestone, body });
    if (dryRun) continue;

    const claimed = rowsOf(
      await db.execute(sql`
        insert into invite_loop_events (kind, subject_id, context) values ('milestone', ${college.id}, ${String(milestone)})
        on conflict do nothing returning id
      `)
    );
    if (!claimed.length) continue;
    try {
      const postId = await officialPost(official, body, { institution_id: college.id, college_slug: college.slug });
      await db.execute(sql`update invite_loop_events set post_id = ${postId} where kind = 'milestone' and subject_id = ${college.id} and context = ${String(milestone)}`);
      if (top.length) await notifyMentions({ text: body, actorId: official.id, referenceId: postId });
      count += 1;
    } catch (error) {
      await db.execute(sql`delete from invite_loop_events where kind = 'milestone' and subject_id = ${college.id} and context = ${String(milestone)}`);
      console.error("[invite-loop] milestone failed:", error);
    }
  }
  return count;
}

/* ------------------------------------------------------------------ */

async function postWeekly(official: Official, dryRun: boolean, plan: InviteLoopPlan, now: Date): Promise<number> {
  if (!isWeeklyShoutoutTime(now)) return 0;
  const db = getDb();
  const week = weekKey(now);
  const [done] = rowsOf(await db.execute(sql`select 1 from invite_loop_events where kind = 'weekly' and subject_id = 'all' and context = ${week}`));
  if (done) return 0;

  const leaders = rowsOf<{ username: string; invites: number }>(
    await db.execute(sql`
      select u.username, count(*)::int as invites from ${CREDITED}
      join user_profiles u on u.id = rc.inviter_id and ${real("u")}
      where rc.kind = 'JOIN' and rc.created_at > now() - interval '7 days'
        and ${notBlocked(sql`u.id`, sql`${official.id}`)}
      group by u.id, u.username
      order by count(*) desc, min(rc.created_at)
      limit ${WEEKLY_TOP}
    `)
  );
  const body = buildWeeklyShoutout(leaders, week);
  if (!body) return 0;
  plan.weekly = body;
  if (dryRun) return 0;

  const claimed = rowsOf(
    await db.execute(sql`
      insert into invite_loop_events (kind, subject_id, context) values ('weekly', 'all', ${week})
      on conflict do nothing returning id
    `)
  );
  if (!claimed.length) return 0;
  try {
    const postId = await officialPost(official, body, { institution_id: null, college_slug: null });
    await db.execute(sql`update invite_loop_events set post_id = ${postId} where kind = 'weekly' and subject_id = 'all' and context = ${week}`);
    await notifyMentions({ text: body, actorId: official.id, referenceId: postId });
    return 1;
  } catch (error) {
    await db.execute(sql`delete from invite_loop_events where kind = 'weekly' and subject_id = 'all' and context = ${week}`);
    console.error("[invite-loop] weekly shoutout failed:", error);
    return 0;
  }
}
