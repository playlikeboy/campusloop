import "server-only";

import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { inviteUrl } from "@/lib/referrals/invite";
import { buildInviteMessage, inviteStoryPath, PLACEHOLDER_SLUG, shortCollegeName } from "@/lib/invite-loop/rules";

function rowsOf<T>(res: unknown): T[] {
  return Array.isArray(res) ? (res as T[]) : (((res as { rows?: T[] }).rows ?? []) as T[]);
}

export interface InviteShareInfo {
  username: string;
  displayName: string;
  link: string;
  /** Short college name, null on the placeholder campus. */
  college: string | null;
  /** Real members (not seeded, not AI, active) at the college, null without a real college. */
  collegeMembers: number | null;
  /** Friends credited as joining with this member's link. */
  invites: number;
  message: string;
  storyPath: string;
}

/**
 * Everything the "Invite your class" sheet and the story image need, with real
 * counts only. Looked up by profile id or username; null for unknown, AI or
 * inactive members. Seeded accounts get their link but an invite count of 0:
 * the count is credited joins of real members, never the stored counter.
 */
export async function getInviteShareInfo(by: { profileId: string } | { username: string }): Promise<InviteShareInfo | null> {
  const where = "profileId" in by ? sql`u.id = ${by.profileId}` : sql`u.username = ${by.username.toLowerCase()}`;
  const [row] = rowsOf<{
    username: string;
    display_name: string;
    college_name: string | null;
    college_slug: string | null;
    institution_id: string | null;
    is_seeded: boolean;
    invites: number;
  }>(
    await getDb().execute(sql`
      select u.username, u.display_name, u.institution_id, u.is_seeded,
        i.name as college_name, i.slug as college_slug,
        (select count(*)::int from referral_credits rc
          join user_profiles inv on inv.id = rc.invited_id
            and inv.status = 'ACTIVE' and inv.is_seeded = false and inv.is_ai = false and inv.onboarding_completed = true
          where rc.inviter_id = u.id and rc.kind = 'JOIN') as invites
      from user_profiles u left join institutions i on i.id = u.institution_id
      where ${where} and u.status = 'ACTIVE' and u.is_ai = false
      limit 1
    `)
  );
  if (!row) return null;

  const realCollege = Boolean(row.institution_id) && row.college_slug !== PLACEHOLDER_SLUG;
  let collegeMembers: number | null = null;
  if (realCollege) {
    const [count] = rowsOf<{ n: number }>(
      await getDb().execute(sql`
        select count(*)::int as n from user_profiles m
        where m.institution_id = ${row.institution_id} and m.status = 'ACTIVE' and m.is_seeded = false and m.is_ai = false
      `)
    );
    collegeMembers = count?.n ?? null;
  }
  const college = realCollege ? shortCollegeName(row.college_name) : null;
  const link = inviteUrl(row.username);
  return {
    username: row.username,
    displayName: row.display_name,
    link,
    college,
    collegeMembers,
    invites: row.is_seeded ? 0 : Number(row.invites) || 0,
    message: buildInviteMessage({ collegeName: college, members: collegeMembers, link }),
    storyPath: inviteStoryPath(row.username),
  };
}
