import "server-only";

import { type SQL, sql } from "drizzle-orm";
import {
  ACTIVATION_WINDOW_DAYS,
  type ActivationFunnel,
  activationFunnelSql,
  buildActivationFunnel,
} from "@/server/admin/activation";
import { IsolateCache } from "@/server/platform/isolate-cache";
import {
  averageRetention,
  bucketFor,
  type CohortRow,
  delta,
  type Delta,
  type FunnelStep,
  funnelSteps,
  groupSources,
  type Period,
  PERIOD_DAYS,
  ratio,
  retentionMatrix,
  stickiness,
} from "@/lib/admin/metrics";
import type { Db } from "./db-context";

/**
 * The /admin command centre. Every block is one SQL round trip, bounded by the
 * period (or a fixed window), and the whole payload is cached for five minutes
 * per isolate, keyed by period and college.
 *
 * "Real" member = user_profiles row with is_seeded = false and is_ai = false.
 * Content counts drop seeded posts and posts by seeded or AI accounts; anonymous
 * posts with no author id are kept. Day buckets use Asia/Kolkata.
 */

const IST = sql.raw(`'Asia/Kolkata'`);
const VIEWER_HUB = "viewer-hub";

function rowsOf(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  return ((result as { rows?: unknown[] })?.rows ?? []) as Record<string, unknown>[];
}
const num = (v: unknown) => Number(v ?? 0) || 0;
const str = (v: unknown) => (v == null ? "" : String(v));
const days = (n: number) => sql.raw(`interval '${Math.max(1, Math.floor(n))} days'`);

export type OverviewScope = { period: Period; college: string | null };

/** WHERE fragment for real members, optionally in one college. Alias p = user_profiles. */
function realMember(scope: OverviewScope, alias = "p"): SQL {
  const a = sql.raw(alias);
  return scope.college
    ? sql`not ${a}.is_seeded and not ${a}.is_ai and ${a}.institution_id = ${scope.college}`
    : sql`not ${a}.is_seeded and not ${a}.is_ai`;
}

/* ───────────────────────── KPIs ───────────────────────── */

export type Kpi = {
  key: string;
  label: string;
  value: number;
  /** Shown instead of the number for ratios, e.g. "23%". */
  display?: string;
  delta?: Delta;
  deltaLabel?: string;
  /** Up is good for most metrics; false for e.g. open reports. */
  upIsGood?: boolean;
  spark?: number[];
  note?: string;
  href?: string;
};

export type MemberStats = {
  total: number;
  totalPrev: number;
  newToday: number;
  newYesterday: number;
  new7: number;
  new7Prev: number;
  new30: number;
  new30Prev: number;
  newPeriod: number;
  newPeriodPrev: number;
  dau: number;
  wau: number;
  mau: number;
  onboarded: number;
  verified: number;
  withCollege: number;
  invited: number;
  pushReach: number;
  emailReach: number;
};

async function getMemberStats(db: Db, scope: OverviewScope): Promise<MemberStats> {
  const d = PERIOD_DAYS[scope.period];
  const r = rowsOf(
    await db.execute(sql`
      with b as (select (now() at time zone ${IST})::date as today),
      m as (
        select p.id, p.created_at, p.last_seen_at, p.onboarding_completed, p.is_college_verified,
               p.referred_by_id, p.email, i.slug
        from user_profiles p join institutions i on i.id = p.institution_id
        where ${realMember(scope)}
      )
      select
        count(*)::int as total,
        count(*) filter (where m.created_at < now() - ${days(d)})::int as total_prev,
        count(*) filter (where (m.created_at at time zone ${IST})::date = b.today)::int as new_today,
        count(*) filter (where (m.created_at at time zone ${IST})::date = b.today - 1)::int as new_yday,
        count(*) filter (where m.created_at >= now() - interval '7 days')::int as n7,
        count(*) filter (where m.created_at >= now() - interval '14 days' and m.created_at < now() - interval '7 days')::int as n7p,
        count(*) filter (where m.created_at >= now() - interval '30 days')::int as n30,
        count(*) filter (where m.created_at >= now() - interval '60 days' and m.created_at < now() - interval '30 days')::int as n30p,
        count(*) filter (where m.created_at >= now() - ${days(d)})::int as np,
        count(*) filter (where m.created_at >= now() - ${days(2 * d)} and m.created_at < now() - ${days(d)})::int as npp,
        count(*) filter (where m.last_seen_at >= now() - interval '1 day')::int as dau,
        count(*) filter (where m.last_seen_at >= now() - interval '7 days')::int as wau,
        count(*) filter (where m.last_seen_at >= now() - interval '30 days')::int as mau,
        count(*) filter (where m.onboarding_completed)::int as onboarded,
        count(*) filter (where m.is_college_verified)::int as verified,
        count(*) filter (where m.slug <> ${VIEWER_HUB})::int as with_college,
        count(*) filter (where m.referred_by_id is not null)::int as invited,
        (select count(*)::int from m where exists (select 1 from push_subscriptions s where s.user_id = m.id)
                                       or exists (select 1 from device_push_tokens t where t.profile_id = m.id)) as push_reach,
        (select count(*)::int from m where m.email is not null and m.email <> ''
                                       and not exists (select 1 from email_unsubscribes u where u.profile_id = m.id)) as email_reach
      from m cross join b
      group by b.today
    `)
  )[0];
  return {
    total: num(r?.total),
    totalPrev: num(r?.total_prev),
    newToday: num(r?.new_today),
    newYesterday: num(r?.new_yday),
    new7: num(r?.n7),
    new7Prev: num(r?.n7p),
    new30: num(r?.n30),
    new30Prev: num(r?.n30p),
    newPeriod: num(r?.np),
    newPeriodPrev: num(r?.npp),
    dau: num(r?.dau),
    wau: num(r?.wau),
    mau: num(r?.mau),
    onboarded: num(r?.onboarded),
    verified: num(r?.verified),
    withCollege: num(r?.with_college),
    invited: num(r?.invited),
    pushReach: num(r?.push_reach),
    emailReach: num(r?.email_reach),
  };
}

/* ───────────────────────── Time series ───────────────────────── */

export type SeriesRow = {
  label: string;
  signups: number;
  active: number;
  posts: number;
  confessions: number;
  comments: number;
  messages: number;
};

/** Content in scope: no seeded posts, no posts by seeded or AI accounts. */
function contentAuthorOk(alias: string): SQL {
  const a = sql.raw(alias);
  return sql`(${a}.id is null or (not ${a}.is_seeded and not ${a}.is_ai))`;
}

/**
 * Per-bucket series for the period, plus the previous period's totals for
 * deltas. One query: bucket grid left-joined to a union of events.
 * "active" = distinct members who did something (posted, commented, voted,
 * messaged, or logged a behaviour event) in that bucket.
 */
async function getSeries(db: Db, scope: OverviewScope): Promise<{ rows: SeriesRow[]; prev: Omit<SeriesRow, "label"> }> {
  const d = PERIOD_DAYS[scope.period];
  const bucket = bucketFor(scope.period);
  const unit = sql.raw(`'${bucket}'`);
  const step = sql.raw(`interval '1 ${bucket}'`);
  const n = bucket === "hour" ? 24 : bucket === "week" ? 13 : d;
  const fmt = sql.raw(bucket === "hour" ? `'HH24:00'` : `'DD Mon'`);
  const since = sql`now() - ${days(2 * d)}`;
  const collegePost = scope.college ? sql`and po.institution_id = ${scope.college}` : sql``;
  const collegeAuthor = scope.college ? sql`and a.institution_id = ${scope.college}` : sql``;

  const result = rowsOf(
    await db.execute(sql`
      with grid as (
        select generate_series(
          date_trunc(${unit}, now() at time zone ${IST}) - ${sql.raw(`${n - 1}`)} * ${step},
          date_trunc(${unit}, now() at time zone ${IST}),
          ${step}
        ) as b
      ),
      ev as (
        select 'signup' as k, p.id as uid, p.created_at as at
          from user_profiles p where ${realMember(scope)} and p.created_at >= ${since}
        union all
        select case when po.type = 'CONFESSION' then 'confession' else 'post' end, po.author_id, po.created_at
          from posts po left join user_profiles a on a.id = po.author_id
          where po.created_at >= ${since} and not po.is_seeded and ${contentAuthorOk("a")} ${collegePost}
        union all
        select 'comment', c.author_id, c.created_at
          from comments c left join user_profiles a on a.id = c.author_id
          where c.created_at >= ${since} and ${contentAuthorOk("a")} ${collegeAuthor}
        union all
        select 'message', m.sender_id, m.created_at
          from messages m join user_profiles a on a.id = m.sender_id
          where m.created_at >= ${since} and not a.is_seeded and not a.is_ai ${collegeAuthor}
      ),
      act as (
        select x.uid, x.at from (
          select author_id as uid, created_at as at from posts where created_at >= ${since} and author_id is not null
          union all select author_id, created_at from comments where created_at >= ${since} and author_id is not null
          union all select user_id, created_at from votes where created_at >= ${since}
          union all select sender_id, created_at from messages where created_at >= ${since}
          union all select user_id, created_at from user_behavior_events where created_at >= ${since}
          union all select user_id, created_at from poll_votes where created_at >= ${since}
        ) x join user_profiles p on p.id = x.uid
        where ${realMember(scope)}
      ),
      cur as (
        select date_trunc(${unit}, ev.at at time zone ${IST}) as b, ev.k, count(*)::int as n
        from ev where ev.at >= now() - ${days(d)} group by 1, 2
      ),
      acur as (
        select date_trunc(${unit}, act.at at time zone ${IST}) as b, count(distinct act.uid)::int as n
        from act where act.at >= now() - ${days(d)} group by 1
      )
      select 'cur' as part, to_char(grid.b, ${fmt}) as label, grid.b as sort,
        coalesce(sum(cur.n) filter (where cur.k = 'signup'), 0)::int as signups,
        coalesce(max(acur.n), 0)::int as active,
        coalesce(sum(cur.n) filter (where cur.k = 'post'), 0)::int as posts,
        coalesce(sum(cur.n) filter (where cur.k = 'confession'), 0)::int as confessions,
        coalesce(sum(cur.n) filter (where cur.k = 'comment'), 0)::int as comments,
        coalesce(sum(cur.n) filter (where cur.k = 'message'), 0)::int as messages
      from grid left join cur on cur.b = grid.b left join acur on acur.b = grid.b
      group by grid.b
      union all
      select 'prev', '', null,
        count(*) filter (where ev.k = 'signup')::int,
        (select count(distinct uid)::int from act where act.at < now() - ${days(d)}),
        count(*) filter (where ev.k = 'post')::int,
        count(*) filter (where ev.k = 'confession')::int,
        count(*) filter (where ev.k = 'comment')::int,
        count(*) filter (where ev.k = 'message')::int
      from ev where ev.at < now() - ${days(d)}
      order by 1, 3
    `)
  );
  const map = (r: Record<string, unknown>) => ({
    signups: num(r.signups),
    active: num(r.active),
    posts: num(r.posts),
    confessions: num(r.confessions),
    comments: num(r.comments),
    messages: num(r.messages),
  });
  const prevRow = result.find((r) => r.part === "prev");
  return {
    rows: result.filter((r) => r.part === "cur").map((r) => ({ label: str(r.label), ...map(r) })),
    prev: prevRow ? map(prevRow) : { signups: 0, active: 0, posts: 0, confessions: 0, comments: 0, messages: 0 },
  };
}

/** Distinct acting members in the current window (for the "active" delta). */
async function getActiveTotals(db: Db, scope: OverviewScope): Promise<{ cur: number; prev: number }> {
  const d = PERIOD_DAYS[scope.period];
  const r = rowsOf(
    await db.execute(sql`
      with act as (
        select x.uid, x.at from (
          select author_id as uid, created_at as at from posts where created_at >= now() - ${days(2 * d)} and author_id is not null
          union all select author_id, created_at from comments where created_at >= now() - ${days(2 * d)} and author_id is not null
          union all select user_id, created_at from votes where created_at >= now() - ${days(2 * d)}
          union all select sender_id, created_at from messages where created_at >= now() - ${days(2 * d)}
          union all select user_id, created_at from user_behavior_events where created_at >= now() - ${days(2 * d)}
          union all select user_id, created_at from poll_votes where created_at >= now() - ${days(2 * d)}
        ) x join user_profiles p on p.id = x.uid
        where ${realMember(scope)}
      )
      select count(distinct uid) filter (where at >= now() - ${days(d)})::int as cur,
             count(distinct uid) filter (where at < now() - ${days(d)})::int as prev
      from act
    `)
  )[0];
  return { cur: num(r?.cur), prev: num(r?.prev) };
}

/* ───────────────────────── Funnel ───────────────────────── */

export type FunnelData = { windowDays: number; steps: FunnelStep[] };

/**
 * Activation funnel for members who joined in the window (at least 30 days so
 * the D7 step has people who could reach it). "Came back" uses the later of
 * last_seen_at and the member's latest action, measured from signup.
 */
async function getFunnelData(db: Db, scope: OverviewScope): Promise<FunnelData> {
  const windowDays = Math.max(30, PERIOD_DAYS[scope.period]);
  const r = rowsOf(
    await db.execute(sql`
      with c as (
        select p.id, p.created_at, p.last_seen_at, p.onboarding_completed, p.is_college_verified, i.slug
        from user_profiles p join institutions i on i.id = p.institution_id
        where ${realMember(scope)} and p.created_at >= now() - ${days(windowDays)}
      ),
      poster as (select distinct po.author_id as uid from posts po join c on c.id = po.author_id),
      last_act as (
        select x.uid, max(x.at) as at from (
          select author_id as uid, created_at as at from posts where author_id in (select id from c)
          union all select author_id, created_at from comments where author_id in (select id from c)
          union all select user_id, created_at from votes where user_id in (select id from c)
          union all select sender_id, created_at from messages where sender_id in (select id from c)
        ) x group by x.uid
      ),
      seen as (
        select c.*, greatest(c.last_seen_at, la.at) as back_at
        from c left join last_act la on la.uid = c.id
      )
      select
        count(*)::int as signed_up,
        count(*) filter (where onboarding_completed)::int as onboarded,
        count(*) filter (where slug <> ${VIEWER_HUB})::int as picked_college,
        count(*) filter (where is_college_verified)::int as verified,
        count(*) filter (where id in (select uid from poster))::int as first_post,
        count(*) filter (where back_at >= created_at + interval '1 day')::int as d1,
        count(*) filter (where back_at >= created_at + interval '7 days')::int as d7,
        count(*) filter (where created_at <= now() - interval '7 days')::int as d7_eligible
      from seen
    `)
  )[0];
  return {
    windowDays,
    steps: funnelSteps([
      { key: "signed_up", label: "Signed up", count: num(r?.signed_up) },
      { key: "onboarded", label: "Finished onboarding", count: num(r?.onboarded) },
      { key: "college", label: "Picked a college", count: num(r?.picked_college) },
      { key: "verified", label: "Verified", count: num(r?.verified) },
      { key: "first_post", label: "Made a first post", count: num(r?.first_post) },
      { key: "d1", label: "Came back after day 1", count: num(r?.d1) },
      { key: "d7", label: "Came back after day 7", count: num(r?.d7) },
    ]),
  };
}

/* ───────────────────────── New-member activation ───────────────────────── */

/** Fixed 30-day cohort split by course arrival and placeholder college (see src/server/admin/activation.ts). */
async function getActivation(db: Db, scope: OverviewScope): Promise<ActivationFunnel> {
  const rows = rowsOf(await db.execute(activationFunnelSql({ windowDays: ACTIVATION_WINDOW_DAYS, college: scope.college })));
  return buildActivationFunnel(rows, ACTIVATION_WINDOW_DAYS);
}

/* ───────────────────────── Retention ───────────────────────── */

export const RETENTION_WEEKS = 6;

export type RetentionData = { rows: CohortRow[]; average: (number | null)[] };

/** Weekly signup cohorts (last 10 weeks), share active in week k after signup, k = 1..6. */
async function getRetention(db: Db, scope: OverviewScope): Promise<RetentionData> {
  const rows = rowsOf(
    await db.execute(sql`
      with cohort as (
        select p.id, p.created_at, date_trunc('week', p.created_at at time zone ${IST})::date as w
        from user_profiles p
        where ${realMember(scope)} and p.created_at >= date_trunc('week', now() at time zone ${IST}) - interval '9 weeks'
      ),
      act as (
        select distinct a.uid, floor(extract(epoch from (a.at - c.created_at)) / 604800)::int as k
        from (
          select author_id as uid, created_at as at from posts where author_id in (select id from cohort)
          union all select author_id, created_at from comments where author_id in (select id from cohort)
          union all select user_id, created_at from votes where user_id in (select id from cohort)
          union all select sender_id, created_at from messages where sender_id in (select id from cohort)
          union all select user_id, created_at from user_behavior_events where user_id in (select id from cohort)
          union all select user_id, created_at from poll_votes where user_id in (select id from cohort)
          union all select user_id, created_at from streak_events where user_id in (select id from cohort)
        ) a join cohort c on c.id = a.uid
        where a.at >= c.created_at + interval '7 days' and a.at < c.created_at + ${days(7 * (RETENTION_WEEKS + 1))}
      )
      select to_char(c.w, 'DD Mon') as week,
        floor(extract(epoch from (now() - min(c.created_at))) / 604800)::int as age_weeks,
        count(distinct c.id)::int as size,
        ${sql.join(
          Array.from({ length: RETENTION_WEEKS }, (_, i) => sql`count(distinct act.uid) filter (where act.k = ${i + 1})::int as ${sql.raw(`w${i + 1}`)}`),
          sql`, `
        )}
      from cohort c left join act on act.uid = c.id
      group by c.w order by c.w
    `)
  );
  const matrix = retentionMatrix(
    rows.map((r) => ({
      cohort: str(r.week),
      size: num(r.size),
      // A cohort's youngest member decides which weeks are complete for everyone;
      // use the oldest member's age minus the cohort's 7-day span, never below 0.
      ageWeeks: Math.max(0, num(r.age_weeks) - 1),
      retained: Array.from({ length: RETENTION_WEEKS }, (_, i) => num(r[`w${i + 1}`])),
    })),
    RETENTION_WEEKS
  );
  return { rows: matrix, average: averageRetention(matrix, RETENTION_WEEKS) };
}

/* ───────────────────────── Colleges ───────────────────────── */

export type CollegeRank = { id: string; name: string; members: number; actions: number };

/** Top colleges by real members and by actions (posts + comments + votes) in the period. Skips the viewer hub. */
async function getCollegeRanks(db: Db, scope: OverviewScope): Promise<{ byMembers: CollegeRank[]; byActivity: CollegeRank[] }> {
  const d = PERIOD_DAYS[scope.period];
  const rows = rowsOf(
    await db.execute(sql`
      with m as (
        select p.id, p.institution_id from user_profiles p join institutions i on i.id = p.institution_id
        where not p.is_seeded and not p.is_ai and i.slug <> ${VIEWER_HUB}
      ),
      a as (
        select x.uid, count(*)::int as n from (
          select author_id as uid from posts where created_at >= now() - ${days(d)} and author_id is not null
          union all select author_id from comments where created_at >= now() - ${days(d)} and author_id is not null
          union all select user_id from votes where created_at >= now() - ${days(d)}
        ) x group by x.uid
      )
      select i.id, i.name, count(m.id)::int as members, coalesce(sum(a.n), 0)::int as actions
      from m join institutions i on i.id = m.institution_id left join a on a.uid = m.id
      group by i.id, i.name
    `)
  ).map((r) => ({ id: str(r.id), name: str(r.name), members: num(r.members), actions: num(r.actions) }));
  return {
    byMembers: [...rows].sort((a, b) => b.members - a.members).slice(0, 8),
    byActivity: rows.filter((r) => r.actions > 0).sort((a, b) => b.actions - a.actions).slice(0, 8),
  };
}

/* ───────────────────────── Acquisition ───────────────────────── */

export type Acquisition = {
  sources: { source: string; n: number }[];
  clicks: number;
  invitedSignups: number;
  directSignups: number;
};

async function getAcquisition(db: Db, scope: OverviewScope): Promise<Acquisition> {
  const d = PERIOD_DAYS[scope.period];
  const [clicks, signups] = await Promise.all([
    db.execute(sql`
      select ref_code as ref, count(*)::int as n from link_clicks
      where created_at >= now() - ${days(d)}
      group by ref_code
    `),
    db.execute(sql`
      select count(*) filter (where p.referred_by_id is not null)::int as invited,
             count(*) filter (where p.referred_by_id is null)::int as direct
      from user_profiles p where ${realMember(scope)} and p.created_at >= now() - ${days(d)}
    `),
  ]);
  const clickRows = rowsOf(clicks).map((r) => ({ ref: r.ref == null ? null : str(r.ref), n: num(r.n) }));
  const s = rowsOf(signups)[0];
  return {
    sources: groupSources(clickRows, 7),
    clicks: clickRows.reduce((t, r) => t + r.n, 0),
    invitedSignups: num(s?.invited),
    directSignups: num(s?.direct),
  };
}

/* ───────────────────────── Needs attention ───────────────────────── */

export type Health = "ok" | "late" | "idle" | "unknown";
export type CronHealth = { name: string; expectEveryMin: number; lastAt: string | null; health: Health; note: string };

export type Attention = {
  openReports: number;
  oldestOpenReportAt: string | null;
  heldPosts: number;
  hubRequests: number;
  failedEmails7d: number;
  queuedEmails: number;
  crons: CronHealth[];
};

function cronHealth(lastAt: string | null, everyMin: number): Health {
  if (!lastAt) return "unknown";
  const ageMin = (Date.now() - new Date(lastAt).getTime()) / 60_000;
  if (ageMin <= everyMin * 3) return "ok";
  if (ageMin <= everyMin * 24) return "late";
  return "idle";
}

async function getAttention(db: Db): Promise<Attention> {
  const r = rowsOf(
    await db.execute(sql`
      select
        (select count(*)::int from reports where status = 'OPEN') as open_reports,
        (select min(created_at) from reports where status = 'OPEN') as oldest_report,
        (select count(*)::int from posts where status = 'PENDING_REVIEW') as held,
        (select count(*)::int from institution_requests where status = 'PENDING') as hubs,
        (select count(*)::int from email_campaign_recipients where status = 'FAILED' and updated_at >= now() - interval '7 days') as failed_emails,
        (select count(*)::int from email_campaign_recipients where status = 'QUEUED') as queued_emails,
        (select max(updated_at) from email_campaign_recipients) as email_last,
        (select max(created_at) from engagement_sends) as engagement_last,
        (select max(created_at) from nudge_sends where source <> 'member') as nudges_last,
        (select max(created_at) from ai_buddy_actions) as ai_last,
        (select max(updated_at) from platform_settings where key like '%last_run%') as settings_last_run,
        (select max(created_at) from telegram_point_events) as telegram_last
    `)
  )[0];
  const ts = (v: unknown) => (v ? new Date(str(v)).toISOString() : null);
  const crons: CronHealth[] = [
    { name: "Email campaigns", expectEveryMin: 5, lastAt: ts(r?.email_last), note: "last recipient update" },
    { name: "Engagement reminders", expectEveryMin: 30, lastAt: ts(r?.engagement_last), note: "last reminder sent" },
    { name: "Nudges", expectEveryMin: 30, lastAt: ts(r?.nudges_last) ?? ts(r?.settings_last_run), note: "last nudge sent" },
    { name: "AI personas", expectEveryMin: 10, lastAt: ts(r?.ai_last), note: "last AI action" },
    { name: "Telegram", expectEveryMin: 15, lastAt: ts(r?.telegram_last), note: "last Telegram points event" },
  ].map((c) => ({ ...c, health: cronHealth(c.lastAt, c.expectEveryMin) }));
  return {
    openReports: num(r?.open_reports),
    oldestOpenReportAt: ts(r?.oldest_report),
    heldPosts: num(r?.held),
    hubRequests: num(r?.hubs),
    failedEmails7d: num(r?.failed_emails),
    queuedEmails: num(r?.queued_emails),
    crons,
  };
}

/* ───────────────────────── Payload ───────────────────────── */

export type Overview = {
  scope: OverviewScope;
  kpis: Kpi[];
  series: SeriesRow[];
  funnel: FunnelData;
  activation: ActivationFunnel;
  retention: RetentionData;
  colleges: { byMembers: CollegeRank[]; byActivity: CollegeRank[] };
  acquisition: Acquisition;
  attention: Attention;
  generatedAt: string;
  /** Blocks whose query failed; the page shows an inline error for each. */
  failed: string[];
  timings: Record<string, number>;
};

const cache = new IsolateCache<Overview>(5 * 60_000, 40);

async function timed<T>(
  name: string,
  failed: string[],
  timings: Record<string, number>,
  fallback: T,
  run: () => Promise<T>
): Promise<T> {
  const t = Date.now();
  try {
    return await run();
  } catch (error) {
    console.error(`[admin overview] ${name} failed:`, error instanceof Error ? error.message : error);
    failed.push(name);
    return fallback;
  } finally {
    timings[name] = Date.now() - t;
  }
}

const EMPTY_MEMBERS: MemberStats = {
  total: 0, totalPrev: 0, newToday: 0, newYesterday: 0, new7: 0, new7Prev: 0, new30: 0, new30Prev: 0,
  newPeriod: 0, newPeriodPrev: 0, dau: 0, wau: 0, mau: 0, onboarded: 0, verified: 0, withCollege: 0,
  invited: 0, pushReach: 0, emailReach: 0,
};

export function buildKpis(
  m: MemberStats,
  series: SeriesRow[],
  prev: Omit<SeriesRow, "label">,
  active: { cur: number; prev: number },
  period: Period
): Kpi[] {
  const sum = (k: keyof Omit<SeriesRow, "label">) => series.reduce((t, r) => t + r[k], 0);
  const spark = (k: keyof Omit<SeriesRow, "label">) => series.map((r) => r[k]);
  const pctOf = (n: number) => `${Math.round(ratio(n, m.total) * 100)}%`;
  const vs = `vs previous ${period}`;
  return [
    { key: "members", label: "Real members", value: m.total, delta: delta(m.total, m.totalPrev), deltaLabel: `vs ${period} ago`, href: "/admin/users" },
    { key: "new_today", label: "New today", value: m.newToday, delta: delta(m.newToday, m.newYesterday), deltaLabel: "vs yesterday", href: "/admin/users?sort=recent" },
    { key: "new_7d", label: "New in 7 days", value: m.new7, delta: delta(m.new7, m.new7Prev), deltaLabel: "vs 7 days before" },
    { key: "new_30d", label: "New in 30 days", value: m.new30, delta: delta(m.new30, m.new30Prev), deltaLabel: "vs 30 days before" },
    { key: "signups", label: `Signups, ${period}`, value: sum("signups"), delta: delta(sum("signups"), prev.signups), deltaLabel: vs, spark: spark("signups") },
    { key: "acting", label: `Acting members, ${period}`, value: active.cur, delta: delta(active.cur, active.prev), deltaLabel: vs, spark: spark("active"), note: "posted, commented, voted, messaged or browsed" },
    { key: "dau", label: "DAU", value: m.dau, note: "seen in the last 24 hours", href: "/admin/users?active=1" },
    { key: "wau", label: "WAU", value: m.wau, note: "seen in the last 7 days", href: "/admin/users?active=7" },
    { key: "mau", label: "MAU", value: m.mau, note: "seen in the last 30 days", href: "/admin/users?active=30" },
    { key: "stickiness", label: "Stickiness", value: stickiness(m.dau, m.mau), display: `${Math.round(stickiness(m.dau, m.mau) * 100)}%`, note: "DAU ÷ MAU" },
    { key: "posts", label: `Posts, ${period}`, value: sum("posts"), delta: delta(sum("posts"), prev.posts), deltaLabel: vs, spark: spark("posts"), href: "/admin/posts" },
    { key: "comments", label: `Comments, ${period}`, value: sum("comments"), delta: delta(sum("comments"), prev.comments), deltaLabel: vs, spark: spark("comments"), href: "/admin/comments" },
    { key: "confessions", label: `Confessions, ${period}`, value: sum("confessions"), delta: delta(sum("confessions"), prev.confessions), deltaLabel: vs, spark: spark("confessions"), href: "/admin/confessions" },
    { key: "onboarded", label: "Onboarding done", value: ratio(m.onboarded, m.total), display: pctOf(m.onboarded), note: `${m.onboarded.toLocaleString("en-IN")} of ${m.total.toLocaleString("en-IN")}`, href: "/admin/users?onboarding=pending" },
    { key: "verified", label: "Verified", value: ratio(m.verified, m.total), display: pctOf(m.verified), note: `${m.verified.toLocaleString("en-IN")} members`, href: "/admin/users?verified=no" },
    { key: "with_college", label: "Picked a college", value: ratio(m.withCollege, m.total), display: pctOf(m.withCollege), note: `${m.withCollege.toLocaleString("en-IN")} members` },
    { key: "push", label: "Push reach", value: m.pushReach, note: `${pctOf(m.pushReach)} of members have a device` },
    { key: "email", label: "Email reach", value: m.emailReach, note: `${pctOf(m.emailReach)} have an email and are subscribed` },
  ];
}

export async function getOverview(db: Db, scope: OverviewScope, { fresh = false } = {}): Promise<Overview> {
  const key = `${scope.period}:${scope.college ?? "all"}`;
  if (!fresh) {
    const hit = cache.get(key);
    if (hit) return hit;
  }
  const failed: string[] = [];
  const timings: Record<string, number> = {};
  const [members, series, active, funnel, activation, retention, colleges, acquisition, attention] = await Promise.all([
    timed("members", failed, timings, EMPTY_MEMBERS, () => getMemberStats(db, scope)),
    timed("series", failed, timings, { rows: [], prev: { signups: 0, active: 0, posts: 0, confessions: 0, comments: 0, messages: 0 } }, () => getSeries(db, scope)),
    timed("active", failed, timings, { cur: 0, prev: 0 }, () => getActiveTotals(db, scope)),
    timed("funnel", failed, timings, { windowDays: 30, steps: [] }, () => getFunnelData(db, scope)),
    timed("activation", failed, timings, buildActivationFunnel([]), () => getActivation(db, scope)),
    timed("retention", failed, timings, { rows: [], average: [] }, () => getRetention(db, scope)),
    timed("colleges", failed, timings, { byMembers: [], byActivity: [] }, () => getCollegeRanks(db, scope)),
    timed("acquisition", failed, timings, { sources: [], clicks: 0, invitedSignups: 0, directSignups: 0 }, () => getAcquisition(db, scope)),
    timed("attention", failed, timings, { openReports: 0, oldestOpenReportAt: null, heldPosts: 0, hubRequests: 0, failedEmails7d: 0, queuedEmails: 0, crons: [] }, () => getAttention(db)),
  ]);
  const payload: Overview = {
    scope,
    kpis: buildKpis(members, series.rows, series.prev, active, scope.period),
    series: series.rows,
    funnel,
    activation,
    retention,
    colleges,
    acquisition,
    attention,
    generatedAt: new Date().toISOString(),
    failed,
    timings,
  };
  if (failed.length === 0) cache.set(key, payload);
  return payload;
}

/** Colleges with real members, for the filter dropdown. Cached with the overview. */
const collegeOptionsCache = new IsolateCache<{ id: string; name: string; members: number }[]>(5 * 60_000, 1);
export async function getCollegeOptions(db: Db): Promise<{ id: string; name: string; members: number }[]> {
  const hit = collegeOptionsCache.get("all");
  if (hit) return hit;
  const rows = rowsOf(
    await db.execute(sql`
      select i.id, i.name, count(*)::int as members
      from user_profiles p join institutions i on i.id = p.institution_id
      where not p.is_seeded and not p.is_ai
      group by i.id, i.name order by members desc, i.name limit 200
    `)
  ).map((r) => ({ id: str(r.id), name: str(r.name), members: num(r.members) }));
  collegeOptionsCache.set("all", rows);
  return rows;
}

/** Real members per college country, most first. Cached like the college options. */
export type CountryMembers = { code: string; members: number };
const countryMembersCache = new IsolateCache<CountryMembers[]>(5 * 60_000, 1);
export async function getMembersByCountry(db: Db): Promise<CountryMembers[]> {
  const hit = countryMembersCache.get("all");
  if (hit) return hit;
  const rows = rowsOf(
    await db.execute(sql`
      select i.country_code as code, count(*)::int as members
      from user_profiles p join institutions i on i.id = p.institution_id
      where not p.is_seeded and not p.is_ai
      group by i.country_code order by members desc, i.country_code
    `)
  ).map((r) => ({ code: str(r.code) || "IN", members: num(r.members) }));
  countryMembersCache.set("all", rows);
  return rows;
}
