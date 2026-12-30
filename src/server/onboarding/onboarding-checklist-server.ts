import "server-only";

import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { awardPoints } from "@/server/social/gamification-server";
import { OFFICIAL_USERNAME, WELCOME_POST_TAG } from "@/server/newcomer-help/rules";
import {
  CHECKLIST_POINTS,
  type ChecklistFacts,
  type ChecklistState,
  deriveChecklist,
  parseStoredChecklist,
} from "@/lib/onboarding/onboarding-checklist";

function rowsOf<T>(res: unknown): T[] {
  return Array.isArray(res) ? (res as T[]) : (((res as { rows?: T[] }).rows ?? []) as T[]);
}

/**
 * Reads the member's checklist from real data. When a new member has just
 * finished every step, marks it complete and gives the points, once: the
 * update only matches while completedAt is unset.
 */
export async function getChecklist(profileId: string): Promise<ChecklistState & { justCompleted: boolean }> {
  const db = getDb();
  const [row] = rowsOf<{
    created_at: string;
    onboarding_checklist: unknown;
    lectures_started: number;
    follows: number;
    welcome_comments: number;
    posts: number;
    push_devices: number;
    invites: number;
  }>(
    await db.execute(sql`
      select u.created_at, u.onboarding_checklist,
        ((select count(*)::int from course_lecture_progress lp where lp.profile_id = u.id)
          + (select count(*)::int from course_enrollments ce where ce.profile_id = u.id and ce.last_lecture_id is not null)) as lectures_started,
        (select count(*)::int from follows f where f.follower_id = u.id) as follows,
        (select count(*)::int from comments c
           join posts p on p.id = c.post_id
           join user_profiles a on a.id = p.author_id
           where c.author_id = u.id and c.status <> 'DELETED'
             and a.username = ${OFFICIAL_USERNAME} and p.body ilike ${`%${WELCOME_POST_TAG}%`}) as welcome_comments,
        (select count(*)::int from posts p where p.author_id = u.id and p.status <> 'DELETED') as posts,
        ((select count(*)::int from push_subscriptions s where s.user_id = u.id)
          + (select count(*)::int from device_push_tokens d where d.profile_id = u.id)) as push_devices,
        (select count(*)::int from referral_credits rc where rc.inviter_id = u.id and rc.kind = 'JOIN') as invites
      from user_profiles u
      where u.id = ${profileId}
    `)
  );
  if (!row) {
    const empty: ChecklistFacts = { lecturesStarted: 0, follows: 0, welcomeComments: 0, posts: 0, pushDevices: 0 };
    return { ...deriveChecklist({ facts: empty, stored: {}, joinedAt: null }), justCompleted: false };
  }

  const state = deriveChecklist({
    facts: {
      lecturesStarted: row.lectures_started,
      follows: row.follows,
      welcomeComments: row.welcome_comments,
      posts: row.posts,
      pushDevices: row.push_devices,
      invites: row.invites,
    },
    stored: parseStoredChecklist(row.onboarding_checklist),
    joinedAt: row.created_at,
  });

  let justCompleted = false;
  if (state.shouldAward) {
    const marked = rowsOf(
      await db.execute(sql`
        update user_profiles
        set onboarding_checklist = coalesce(onboarding_checklist, '{}'::jsonb) || jsonb_build_object('completedAt', now()::text)
        where id = ${profileId} and coalesce(onboarding_checklist->>'completedAt', '') = ''
        returning id
      `)
    );
    if (marked.length) {
      justCompleted = true;
      await awardPoints(profileId, CHECKLIST_POINTS, "ONBOARDING_CHECKLIST", { bypassCaps: true }).catch((error) => {
        console.warn("[onboarding-checklist] award failed:", error);
      });
    }
  }
  return { ...state, shouldAward: false, justCompleted };
}

export async function dismissChecklist(profileId: string): Promise<void> {
  await getDb().execute(sql`
    update user_profiles
    set onboarding_checklist = coalesce(onboarding_checklist, '{}'::jsonb) || '{"dismissed": true}'::jsonb
    where id = ${profileId}
  `);
}

/** The member sent their invite link from the "Invite your class" sheet: ticks the checklist step. First time only. */
export async function markInviteShared(profileId: string): Promise<void> {
  await getDb().execute(sql`
    update user_profiles
    set onboarding_checklist = coalesce(onboarding_checklist, '{}'::jsonb) || jsonb_build_object('invitedAt', now()::text)
    where id = ${profileId} and coalesce(onboarding_checklist->>'invitedAt', '') = ''
  `);
}
