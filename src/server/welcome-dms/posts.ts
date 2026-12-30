import "server-only";

import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { posts } from "@/server/db/schema";
import { notifyMentions } from "@/server/notifications/notifications";
import { buildWelcomePost, type WelcomeBuddy } from "@/lib/welcome-dms/messages";
import { factsFor, WELCOME_SENDERS, WELCOME_WINDOW_HOURS } from "./send";

/**
 * A public welcome post from @campusloop for each new member, on their own
 * campus feed, tagging them so they get a "mentioned you" notification and
 * classmates are invited to comment. Posted 5+ minutes after joining (after
 * the @campusloop DM), at most a few per cron run so feeds never fill up with
 * welcomes. Claimed in welcome_dms with sender "welcome_post", so each member
 * gets one post ever. WELCOME_POSTS_ENABLED=false stops it.
 */

export const WELCOME_POST_DELAY_MINUTES = 5;
export const WELCOME_POSTS_PER_RUN = 3;
const PLACEHOLDER_SLUG = "viewer-hub";

type Row = Parameters<typeof factsFor>[0] & { username: string };

function rowsOf<T>(res: unknown): T[] {
  return Array.isArray(res) ? (res as T[]) : (((res as { rows?: T[] }).rows ?? []) as T[]);
}

export async function sweepWelcomePosts({ dryRun = false } = {}) {
  if (process.env.WELCOME_POSTS_ENABLED === "false") return { paused: true, posted: 0, planned: [] as string[] };
  const db = getDb();
  const [official] = rowsOf<{ id: string; institution_id: string }>(
    await db.execute(sql`select id, institution_id from user_profiles where username = ${WELCOME_SENDERS.campusloop} and status = 'ACTIVE'`)
  );
  if (!official) return { paused: false, posted: 0, planned: [] as string[] };

  const rows = rowsOf<Row>(
    await db.execute(sql`
      select p.id, p.username, p.display_name, p.branch, p.year, p.interests, p.created_at, p.institution_id,
        i.name as college_name, i.slug as college_slug,
        (select count(*)::int from user_profiles m
           where m.institution_id = p.institution_id and m.is_seeded = false and m.is_ai = false and m.status = 'ACTIVE') as college_members,
        null::text[] as sent
      from user_profiles p
      left join institutions i on i.id = p.institution_id
      where p.onboarding_completed = true and p.status = 'ACTIVE' and p.is_seeded = false and p.is_ai = false
        and p.username not in (${WELCOME_SENDERS.campusloop}, ${WELCOME_SENDERS.founder})
        and p.created_at > now() - make_interval(hours => ${WELCOME_WINDOW_HOURS})
        and p.created_at < now() - make_interval(mins => ${WELCOME_POST_DELAY_MINUTES})
        and not exists (select 1 from welcome_dms w where w.user_id = p.id and w.sender = 'welcome_post')
        and not exists (select 1 from blocks b where (b.blocker_id = p.id and b.blocked_user_id = ${official.id})
                                              or (b.blocker_id = ${official.id} and b.blocked_user_id = p.id))
      order by p.created_at
      limit ${WELCOME_POSTS_PER_RUN}
    `)
  );

  const planned: string[] = [];
  let posted = 0;
  for (const row of rows) {
    const onRealCampus = Boolean(row.institution_id) && row.college_slug !== PLACEHOLDER_SLUG;
    const buddy = await pickBuddy(row.id, onRealCampus ? row.institution_id : null, official.id);
    const body = buildWelcomePost({ ...factsFor(row), username: row.username, buddy });
    planned.push(row.username);
    if (dryRun) continue;

    const claimed = rowsOf(
      await db.execute(
        sql`insert into welcome_dms (user_id, sender, body) values (${row.id}, 'welcome_post', ${body}) on conflict do nothing returning user_id`
      )
    );
    if (!claimed.length) continue;

    try {
      // Members with a real college get the post on their campus feed; the
      // placeholder campus is hidden, so those welcomes go India-wide instead.
      const onCampus = onRealCampus;
      const [post] = await db
        .insert(posts)
        .values({
          authorId: official.id,
          institutionId: onCampus && row.institution_id ? row.institution_id : official.institution_id,
          type: "NORMAL",
          scope: onCampus ? "CAMPUS" : "INDIA",
          body,
          status: "PUBLISHED",
          isSeeded: false,
        })
        .returning({ id: posts.id });
      await db.execute(sql`update welcome_dms set message_id = ${post.id} where user_id = ${row.id} and sender = 'welcome_post'`);
      await notifyMentions({ text: body, actorId: official.id, referenceId: post.id });
      posted += 1;
    } catch (error) {
      await db.execute(sql`delete from welcome_dms where user_id = ${row.id} and sender = 'welcome_post'`);
      console.error("[welcome-posts] failed:", error);
    }
  }
  return { paused: false, posted, planned };
}

/**
 * Someone already here to tag in the welcome post: a real member seen in the
 * last 3 days, from the newcomer's college when possible, who has posted or
 * commented before. Nobody is tagged in more than one welcome post per 48 hours.
 */
async function pickBuddy(memberId: string, institutionId: string | null, officialId: string): Promise<WelcomeBuddy | null> {
  const [buddy] = rowsOf<{ username: string; display_name: string | null; same_college: boolean }>(
    await getDb().execute(sql`
      select u.username, u.display_name,
        (${institutionId}::text is not null and u.institution_id = ${institutionId}) as same_college
      from user_profiles u
      where u.status = 'ACTIVE' and u.is_seeded = false and u.is_ai = false and u.onboarding_completed = true
        and u.id <> ${memberId} and u.id <> ${officialId}
        and u.username <> ${WELCOME_SENDERS.founder}
        and u.last_seen_at > now() - interval '3 days'
        and u.created_at < now() - interval '1 day'
        and not exists (select 1 from blocks b where (b.blocker_id = u.id and b.blocked_user_id = ${memberId})
                                              or (b.blocker_id = ${memberId} and b.blocked_user_id = u.id))
        and not exists (select 1 from welcome_dms w where w.sender = 'welcome_post'
                          and w.created_at > now() - interval '48 hours'
                          and w.body ilike '%@' || u.username || '%')
      order by same_college desc,
        (exists (select 1 from comments c where c.author_id = u.id)
          or exists (select 1 from posts p where p.author_id = u.id)) desc,
        random()
      limit 1
    `)
  );
  return buddy ? { username: buddy.username, displayName: buddy.display_name, sameCollege: Boolean(buddy.same_college) } : null;
}
