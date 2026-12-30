import { type SQL, sql } from "drizzle-orm";
import { posts } from "@/server/db/schema";
import { CONNECTOR_TAG, MILESTONE_TAG, OFFICIAL_USERNAME } from "@/lib/invite-loop/rules";

/**
 * How many posts one account may have in a shared feed. Without a limit a
 * single busy account fills the whole page: Latest is purely chronological, and
 * ranked sorts only discount repeat authors.
 *
 * A post is left out once its author has this many newer ones within the
 * following 7 days, so the newest always win. Nothing is deleted or hidden:
 * the rest stay on the author's profile, on hashtag pages and at their own link.
 *
 * A post for everyone is counted only against others for everyone. Posts for one
 * college are hidden from outsiders, and must not use up the places they can see.
 *
 * The window is a week, not a day, because a daily limit does not hold back an
 * account that posts every day (measured on 2026-12-28: 25 of the latest 30).
 */

/** Posts of one type, per author, per rolling week. */
export const AUTHOR_WEEKLY_CAP = 5;
/**
 * Automatic @campusloop posts (the daily poll, welcomes, invite applause,
 * milestones) per rolling week. Polls close after 24 hours, so older ones are
 * only noise, and in a quiet week they used to be most of the feed.
 */
export const OFFICIAL_ROUTINE_WEEKLY_CAP = 2;

const WELCOME_TAG = "#NewOnCampusLoop";
/** Text posts written by a cron job. Broadcasts from the same account carry none of these tags. */
const ROUTINE_TAGS = [WELCOME_TAG, CONNECTOR_TAG, MILESTONE_TAG].join("|");

export interface AuthorCapOptions {
  /** Count within the post's own campus. Use on a campus feed. */
  perCampus?: boolean;
  /** Snapshot time of the scroll session; newer posts are not counted. */
  before?: Date | null;
}

/** WHERE condition that keeps each author's newest few posts. */
export function authorWeeklyCapSql({ perCampus = false, before = null }: AuthorCapOptions = {}): SQL {
  const newerCount = (match: SQL) => sql`(
    select count(*) from posts newer
    where newer.author_id = ${posts.authorId}
      and newer.status = 'PUBLISHED'
      and newer.is_anonymous = false
      and newer.community_id is not distinct from ${posts.communityId}
      and (newer.created_at, newer.id) > (${posts.createdAt}, ${posts.id})
      and newer.created_at < ${posts.createdAt} + interval '7 days'
      and (newer.scope <> 'CAMPUS' or newer.community_id is not null
        or (${posts.scope} = 'CAMPUS' and newer.institution_id = ${posts.institutionId}))
      ${perCampus ? sql`and newer.institution_id = ${posts.institutionId}` : sql``}
      ${before ? sql`and newer.created_at < ${before.toISOString()}` : sql``}
      and ${match}
  )`;

  const isOfficialRoutine = sql`((${posts.type} = 'POLL' or ${posts.body} ~* ${ROUTINE_TAGS})
    and ${posts.authorId} in (select id from user_profiles where username = ${OFFICIAL_USERNAME}))`;
  const newerRoutine = newerCount(sql`(newer.type = 'POLL' or newer.body ~* ${ROUTINE_TAGS})`);
  const newerSameType = newerCount(sql`newer.type = ${posts.type}`);

  return sql`(
    ${posts.authorId} is null
    or ${posts.isAnonymous} = true
    or ${posts.type} = 'CONFESSION'
    or case when ${isOfficialRoutine}
      then ${newerRoutine} < ${OFFICIAL_ROUTINE_WEEKLY_CAP}
      else ${newerSameType} < ${AUTHOR_WEEKLY_CAP}
    end
  )`;
}
