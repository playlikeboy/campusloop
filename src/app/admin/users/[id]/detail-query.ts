import "server-only";

import { sql } from "drizzle-orm";
import type { Db } from "@/app/admin/_lib/db-context";

function rowsOf(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  return ((result as { rows?: unknown[] })?.rows ?? []) as Record<string, unknown>[];
}
const num = (v: unknown) => Number(v ?? 0) || 0;
const str = (v: unknown) => (v == null ? "" : String(v));
const iso = (v: unknown) => (v ? new Date(String(v)).toISOString() : null);

export type UserDetail = {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  officialName: string | null;
  email: string | null;
  avatarUrl: string | null;
  bio: string | null;
  college: string;
  collegeId: string;
  collegeSlug: string;
  course: string | null;
  branch: string | null;
  year: number | null;
  role: string;
  status: string;
  verified: boolean;
  verificationMethod: string | null;
  verifiedAt: string | null;
  onboarded: boolean;
  isSeeded: boolean;
  isAi: boolean;
  points: number;
  referralCount: number;
  invitedBy: string | null;
  lastSeenAt: string | null;
  createdAt: string;
  sanction: { suspendedUntil: string | null; shadowLimited: boolean; reason: string | null; updatedAt: string | null } | null;
  counts: { posts: number; comments: number; followers: number; following: number; reportsBy: number; reportsAgainst: number; invited: number; messages: number };
  devices: { webPush: number; webPushFailing: number; expo: number; lastExpoSeen: string | null; telegram: string | null };
  email_: { hasEmail: boolean; unsubscribed: boolean; unsubscribedAt: string | null; sent: number; failed: number; lastSentAt: string | null };
  location: string | null;
};

export async function getUserDetail(db: Db, id: string): Promise<UserDetail | null> {
  const r = rowsOf(
    await db.execute(sql`
      select p.*, i.name as college, i.slug as college_slug, ref.username as invited_by,
        s.suspended_until, s.shadow_limited, s.reason as sanction_reason, s.updated_at as sanction_updated,
        (select count(*)::int from posts where author_id = p.id and not is_anonymous) as n_posts,
        (select count(*)::int from comments where author_id = p.id and not is_anonymous) as n_comments,
        (select count(*)::int from follows where following_id = p.id) as n_followers,
        (select count(*)::int from follows where follower_id = p.id) as n_following,
        (select count(*)::int from reports where reporter_id = p.id) as n_reports_by,
        (select count(*)::int from reports r where (r.target_type = 'USER' and r.target_id = p.id)
           or (r.target_type = 'POST' and r.target_id in (select id from posts where author_id = p.id and not is_anonymous))
           or (r.target_type = 'COMMENT' and r.target_id in (select id from comments where author_id = p.id and not is_anonymous))) as n_reports_against,
        (select count(*)::int from user_profiles x where x.referred_by_id = p.id) as n_invited,
        (select count(*)::int from messages where sender_id = p.id) as n_messages,
        (select count(*)::int from push_subscriptions where user_id = p.id) as web_push,
        (select count(*)::int from push_subscriptions where user_id = p.id and failure_count > 0) as web_push_failing,
        (select count(*)::int from device_push_tokens where profile_id = p.id) as expo,
        (select max(last_seen_at) from device_push_tokens where profile_id = p.id) as expo_seen,
        (select coalesce('@' || telegram_username, first_name, 'linked') from telegram_links where profile_id = p.id limit 1) as telegram,
        (select created_at from email_unsubscribes where profile_id = p.id order by created_at desc limit 1) as unsub_at,
        (select count(*)::int from email_campaign_recipients where profile_id = p.id and status = 'SENT') as emails_sent,
        (select count(*)::int from email_campaign_recipients where profile_id = p.id and status = 'FAILED') as emails_failed,
        (select max(sent_at) from email_campaign_recipients where profile_id = p.id) as email_last,
        (select concat_ws(', ', city, region, country) from user_locations where profile_id = p.id) as location
      from user_profiles p
      join institutions i on i.id = p.institution_id
      left join user_profiles ref on ref.id = p.referred_by_id
      left join user_sanctions s on s.profile_id = p.id
      where p.id = ${id}
      limit 1
    `)
  )[0];
  if (!r) return null;
  return {
    id: str(r.id),
    userId: str(r.user_id),
    username: str(r.username),
    displayName: str(r.display_name),
    officialName: r.official_name ? str(r.official_name) : null,
    email: r.email ? str(r.email) : null,
    avatarUrl: r.avatar_url ? str(r.avatar_url) : null,
    bio: r.bio ? str(r.bio) : null,
    college: str(r.college),
    collegeId: str(r.institution_id),
    collegeSlug: str(r.college_slug),
    course: r.course ? str(r.course) : null,
    branch: r.branch ? str(r.branch) : null,
    year: r.year == null ? null : num(r.year),
    role: str(r.role),
    status: str(r.status),
    verified: Boolean(r.is_college_verified),
    verificationMethod: r.verification_method ? str(r.verification_method) : null,
    verifiedAt: iso(r.verified_at),
    onboarded: Boolean(r.onboarding_completed),
    isSeeded: Boolean(r.is_seeded),
    isAi: Boolean(r.is_ai),
    points: num(r.points),
    referralCount: num(r.referral_count),
    invitedBy: r.invited_by ? str(r.invited_by) : null,
    lastSeenAt: iso(r.last_seen_at),
    createdAt: iso(r.created_at) ?? new Date(0).toISOString(),
    sanction:
      r.sanction_updated != null
        ? { suspendedUntil: iso(r.suspended_until), shadowLimited: Boolean(r.shadow_limited), reason: r.sanction_reason ? str(r.sanction_reason) : null, updatedAt: iso(r.sanction_updated) }
        : null,
    counts: {
      posts: num(r.n_posts),
      comments: num(r.n_comments),
      followers: num(r.n_followers),
      following: num(r.n_following),
      reportsBy: num(r.n_reports_by),
      reportsAgainst: num(r.n_reports_against),
      invited: num(r.n_invited),
      messages: num(r.n_messages),
    },
    devices: {
      webPush: num(r.web_push),
      webPushFailing: num(r.web_push_failing),
      expo: num(r.expo),
      lastExpoSeen: iso(r.expo_seen),
      telegram: r.telegram ? str(r.telegram) : null,
    },
    email_: {
      hasEmail: Boolean(r.email),
      unsubscribed: Boolean(r.unsub_at),
      unsubscribedAt: iso(r.unsub_at),
      sent: num(r.emails_sent),
      failed: num(r.emails_failed),
      lastSentAt: iso(r.email_last),
    },
    location: r.location ? str(r.location) || null : null,
  };
}

export type TimelineKind = "signup" | "post" | "comment" | "report_by" | "report_against" | "admin" | "points" | "invite" | "engagement";

export type TimelineItem = { kind: TimelineKind; at: string; title: string; detail: string | null; href: string | null };

/**
 * Newest-first activity for one member, 50 items max. Anonymous posts and
 * comments are left out on purpose: linking them to the member is an identity
 * reveal, which only the audited reveal flow may do. Each source is limited
 * on its own so one busy table cannot crowd out the rest.
 */
export async function getUserTimeline(db: Db, id: string): Promise<TimelineItem[]> {
  const rows = rowsOf(
    await db.execute(sql`
      (select 'post' as kind, created_at as at, type::text as title, left(coalesce(title, body), 160) as detail, '/post/' || id as href, status::text as extra
        from posts where author_id = ${id} and not is_anonymous order by created_at desc limit 25)
      union all
      (select 'comment', created_at, 'Comment', left(body, 160), '/post/' || post_id, status::text
        from comments where author_id = ${id} and not is_anonymous order by created_at desc limit 25)
      union all
      (select 'report_by', created_at, 'Reported a ' || lower(target_type::text), reason || coalesce(': ' || left(details, 120), ''), '/admin/reports', status::text
        from reports where reporter_id = ${id} order by created_at desc limit 15)
      union all
      (select 'report_against', r.created_at, 'Their ' || lower(r.target_type::text) || ' was reported', r.reason || coalesce(': ' || left(r.details, 120), ''), '/admin/reports', r.status::text
        from reports r where (r.target_type = 'USER' and r.target_id = ${id})
          or (r.target_type = 'POST' and r.target_id in (select id from posts where author_id = ${id} and not is_anonymous))
          or (r.target_type = 'COMMENT' and r.target_id in (select id from comments where author_id = ${id} and not is_anonymous))
        order by r.created_at desc limit 15)
      union all
      (select 'admin', created_at, action, coalesce(reason, ''), '/admin/audit?target=' || target_id, coalesce(admin_username, '')
        from admin_audit_log where target_type = 'USER' and target_id = ${id} order by created_at desc limit 25)
      union all
      (select 'points', created_at, (case when points >= 0 then '+' else '' end) || points || ' Loop Points', reason, null, null
        from telegram_point_events where profile_id = ${id} order by created_at desc limit 15)
      union all
      (select 'invite', created_at, 'Invited @' || username, display_name, '/admin/users/' || id, null
        from user_profiles where referred_by_id = ${id} order by created_at desc limit 15)
      union all
      (select 'engagement', created_at, 'Nudge: ' || template_key, coalesce(title, '') || ' (' || channel || ', ' || status || ')', null, null
        from nudge_sends where profile_id = ${id} order by created_at desc limit 10)
      union all
      (select 'signup', created_at, 'Joined CampusLoop', null, null, null from user_profiles where id = ${id})
      order by at desc
      limit 50
    `)
  );
  return rows.map((r) => {
    const kind = str(r.kind) as TimelineKind;
    const extra = r.extra ? str(r.extra) : "";
    let detail = r.detail ? str(r.detail) : null;
    if (kind === "admin" && extra) detail = `by @${extra}${detail ? ` · ${detail}` : ""}`;
    if ((kind === "post" || kind === "comment") && extra && extra !== "PUBLISHED") detail = `[${extra.toLowerCase()}] ${detail ?? ""}`;
    if ((kind === "report_by" || kind === "report_against") && extra) detail = `${detail ?? ""} · ${extra.toLowerCase()}`;
    return {
      kind,
      at: iso(r.at) ?? new Date(0).toISOString(),
      title: kind === "post" ? `Posted (${str(r.title).toLowerCase()})` : str(r.title),
      detail,
      href: r.href ? str(r.href) : null,
    };
  });
}

/** Behaviour-event counts in the last 30 days, the closest thing to a login history. */
export async function getUserEventCounts(db: Db, id: string): Promise<{ type: string; n: number; last: string | null }[]> {
  return rowsOf(
    await db.execute(sql`
      select event_type as type, count(*)::int as n, max(created_at) as last
      from user_behavior_events where user_id = ${id} and created_at >= now() - interval '30 days'
      group by event_type order by n desc limit 10
    `)
  ).map((r) => ({ type: str(r.type), n: num(r.n), last: iso(r.last) }));
}
