import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";

export interface InviterStatsRow {
  username: string;
  displayName: string;
  /** /join?invite=, ?ref= and own short-link clicks. */
  clicks: number;
  /** Members whose referred_by_id is this member. */
  joins: number;
  /** Joins paid out in referral_credits (passed the anti-abuse checks). */
  credited: number;
  /** YYYY-MM-DD (UTC) of the latest click. */
  lastClickAt: string | null;
}

/** Invite clicks and joins per member, for /admin/links. */
export async function getInviterStats(limit = 100): Promise<InviterStatsRow[]> {
  const result = await getDb().execute(sql`
    with clicks as (
      select coalesce(owner.username, lower(c.ref_code)) as username, count(*)::int as n, max(c.created_at) as last_at
      from link_clicks c
      left join short_links s on s.id = c.short_link_id
      left join user_profiles owner on owner.id = s.created_by
      where c.ref_code is not null and c.ref_code not like 'utm:%'
      group by 1
    ),
    joins as (
      select referred_by_id as id, count(*)::int as n from user_profiles
      where referred_by_id is not null group by 1
    ),
    credited as (
      select inviter_id as id, count(*)::int as n from referral_credits where kind = 'JOIN' group by 1
    )
    select p.username, p.display_name as "displayName",
      coalesce(c.n, 0) as clicks, coalesce(j.n, 0) as joins, coalesce(cr.n, 0) as credited,
      c.last_at::date::text as "lastClickAt"
    from user_profiles p
    left join clicks c on c.username = p.username
    left join joins j on j.id = p.id
    left join credited cr on cr.id = p.id
    where c.n is not null or j.n is not null or cr.n is not null
    order by credited desc, joins desc, clicks desc
    limit ${limit}
  `);
  return (result.rows ?? []) as unknown as InviterStatsRow[];
}
