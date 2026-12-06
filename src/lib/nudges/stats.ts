import "server-only";

import { and, eq, gte, inArray, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import type { getDb } from "@/db";
import {
  askMessages,
  comments,
  devicePushTokens,
  emailUnsubscribes,
  engagementPrefs,
  engagementSends,
  events,
  institutions,
  notifications,
  posts,
  pushSubscriptions,
  secretCrushes,
  streakEvents,
  userProfiles,
} from "@/db/schema";
import { nudgeSends } from "@/db/schema/nudges";
import { firstNameFrom } from "@/lib/email-campaigns/render";
import { isDeliverableEmail } from "@/lib/email-campaigns/segments";
import { needsCollegePrompt } from "@/lib/college-prompt";
import { DEMO_CREDENTIALS } from "@/lib/demo-credentials";
import { campusShortName } from "@/lib/growth/campus-stats";
import { challengeProgress, daysLeft } from "@/lib/seasons";
import { getSeasonCounts } from "@/lib/seasons/progress";
import { getServerSeason } from "@/lib/seasons/server";
import { calculateCurrentStreakFromDates, getYesterdayDateString } from "@/lib/streaks/streak-service";
import { isCollegeVerifiedUser } from "@/lib/user-verification";
import { istDayStart, istInfo, type SendRecord, type UserNudgeStats } from "./engine";
import { NUDGE_TEMPLATES, type NudgeTemplate } from "./templates";

/**
 * Loads real numbers for the engine. Every count here is a query over real,
 * published, non-seeded data; nothing is estimated or padded.
 * Queries run per chunk of 500 students and only for what the open templates need.
 */

type Db = ReturnType<typeof getDb>;
const DAY_MS = 86_400_000;
const CHUNK = 500;

export interface CandidateRow {
  id: string;
  displayName: string;
  officialName: string | null;
  email: string | null;
  role: "STUDENT" | "MODERATOR" | "ADMIN";
  isCollegeVerified: boolean;
  institutionId: string;
  institutionName: string | null;
  institutionSlug: string | null;
  lastSeenAt: Date | null;
  createdAt: Date;
  onboardingCompleted: boolean;
  dob: string | null;
  isDobPrivate: boolean;
}

export const candidateColumns = {
  id: userProfiles.id,
  displayName: userProfiles.displayName,
  officialName: userProfiles.officialName,
  email: userProfiles.email,
  role: userProfiles.role,
  isCollegeVerified: userProfiles.isCollegeVerified,
  institutionId: userProfiles.institutionId,
  institutionName: institutions.name,
  institutionSlug: institutions.slug,
  lastSeenAt: userProfiles.lastSeenAt,
  createdAt: userProfiles.createdAt,
  onboardingCompleted: userProfiles.onboardingCompleted,
  dob: userProfiles.dob,
  isDobPrivate: userProfiles.isDobPrivate,
};

/** Real people only: active, not seeded, not the public demo account. */
export function realUserConditions(): SQL[] {
  return [
    eq(userProfiles.status, "ACTIVE"),
    eq(userProfiles.isSeeded, false),
    eq(userProfiles.isAi, false),
    sql`coalesce(lower(${userProfiles.email}), '') <> ${DEMO_CREDENTIALS.email.toLowerCase()}`,
    sql`${userProfiles.username} <> ${DEMO_CREDENTIALS.username}`,
  ];
}

export async function loadCandidatesByIds(db: Db, ids: string[]): Promise<CandidateRow[]> {
  const out: CandidateRow[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    out.push(
      ...(await db
        .select(candidateColumns)
        .from(userProfiles)
        .leftJoin(institutions, eq(institutions.id, userProfiles.institutionId))
        .where(and(inArray(userProfiles.id, ids.slice(i, i + CHUNK)), ...realUserConditions())))
    );
  }
  return out;
}

function chunks<T>(list: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += CHUNK) out.push(list.slice(i, i + CHUNK));
  return out;
}

async function safe<T>(label: string, fallback: T, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    console.warn(`[nudges] ${label} failed:`, error instanceof Error ? error.message : error);
    return fallback;
  }
}

/** A parameterised `(id1, id2, ...)` list for raw SQL. */
function idList(ids: string[]): SQL {
  return sql`(${sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `
  )})`;
}

function rowsOf(res: unknown): Record<string, unknown>[] {
  return ((res as { rows?: Record<string, unknown>[] }).rows ?? (res as Record<string, unknown>[])) || [];
}

/** What the open templates need, so a 10am run never computes streaks and so on. */
export interface Needs {
  campusSinceVisit: boolean;
  chats: boolean;
  notifications: boolean;
  asks: boolean;
  crushes: boolean;
  institution: boolean;
  streak: boolean;
  season: boolean;
  posted: boolean;
  /** New-member templates (members up to 7 days old). */
  courseResume: boolean;
  replies: boolean;
  classmates: boolean;
  qaAnswers: boolean;
}

export function needsFor(templates: NudgeTemplate[]): Needs {
  const keys = new Set(templates.map((t) => t.key));
  const any = (...k: string[]) => k.some((x) => keys.has(x));
  return {
    campusSinceVisit: any("inactive_3d", "inactive_7d", "inactive_14d", "new_posts", "new_confessions"),
    chats: any("unread_chats"),
    notifications: any("unread_notifications"),
    asks: any("ask_waiting"),
    crushes: any("crush_vault"),
    institution: any("new_members", "first_week", "weekend_campus", "weekend_events", "events_today", "birthday_classmates"),
    streak: any("streak_at_risk", "streak_big"),
    season: any("season_almost_done", "season_last_days"),
    posted: any("first_week"),
    courseResume: any("day1_course_resume"),
    replies: any("day1_replies"),
    classmates: any("day2_classmates"),
    qaAnswers: any("qa_answered"),
  };
}

/** The official account's posts and mentions (welcome posts) are not people replying. */
const OFFICIAL_USERNAME = "campusloop";

/** Course titles go into push and email copy: drop markdown and control characters, keep it short. */
export function cleanCourseTitle(title: string | null | undefined): string | null {
  const value = (title ?? "")
    // biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control characters is the point
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/[[\]()*_`#<>|~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!value) return null;
  return value.length > 48 ? `${value.slice(0, 47).trimEnd()}…` : value;
}

/** A display name that looks like a handle ("Tr31842") is not used as a first name; the copy falls back instead. */
export function cleanFirstName(name: string | null | undefined): string | null {
  const value = (name ?? "").trim();
  if (!value || /\d|_|@/.test(value) || value.length > 20) return null;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export const ALL_NEEDS: Needs = needsFor(NUDGE_TEMPLATES);

export interface LoadOptions {
  now: Date;
  needs: Needs;
  /** nudge_sends rows to leave out of history (the queued rows being sent right now). */
  excludeSendIds?: string[];
  /** Most students whose season progress is computed per call (it is several queries each). */
  seasonLimit?: number;
}

export interface LoadedStats {
  stats: Map<string, UserNudgeStats>;
  /** Activity per IST hour across everyone loaded. */
  globalHours: number[];
}

export async function loadNudgeStats(db: Db, rows: CandidateRow[], opts: LoadOptions): Promise<LoadedStats> {
  const { now, needs } = opts;
  const ids = rows.map((r) => r.id);
  const ist = istInfo(now);
  const dayStart = istDayStart(now);
  const exclude = new Set(opts.excludeSendIds ?? []);

  const pushable = new Set<string>();
  const unsubscribedIds = new Set<string>();
  const unsubscribedEmails = new Set<string>();
  const remindersOff = new Set<string>();
  const history = new Map<string, SendRecord[]>();
  const counts = new Map<string, Record<string, number>>();
  const hours = new Map<string, number[]>();
  const streakLen = new Map<string, number>();
  const texts = new Map<string, Record<string, string>>();
  const urls = new Map<string, Record<string, string>>();
  const setText = (id: string, key: string, value: string) => texts.set(id, { ...(texts.get(id) ?? {}), [key]: value });
  const setUrl = (id: string, key: string, value: string) => urls.set(id, { ...(urls.get(id) ?? {}), [key]: value });
  const posted = new Set<string>();
  const bump = (id: string, key: string, n: number) => {
    const c = counts.get(id) ?? {};
    c[key] = n;
    counts.set(id, c);
  };
  const addHistory = (id: string, rec: SendRecord) => history.set(id, [...(history.get(id) ?? []), rec]);

  const lastSeenFloor = new Date(now.getTime() - 45 * DAY_MS);

  for (const part of chunks(ids)) {
    const emails = rows
      .filter((r) => part.includes(r.id))
      .map((r) => r.email?.trim().toLowerCase())
      .filter((e): e is string => Boolean(e));

    const [web, app, unsubs, prefs, sends, engage, activity] = await Promise.all([
      safe("push subs", [] as { id: string }[], () =>
        db.selectDistinct({ id: pushSubscriptions.userId }).from(pushSubscriptions).where(inArray(pushSubscriptions.userId, part))
      ),
      safe("app tokens", [] as { id: string }[], () =>
        db.selectDistinct({ id: devicePushTokens.profileId }).from(devicePushTokens).where(inArray(devicePushTokens.profileId, part))
      ),
      safe("unsubscribes", [] as { profileId: string | null; email: string }[], () =>
        db
          .select({ profileId: emailUnsubscribes.profileId, email: emailUnsubscribes.email })
          .from(emailUnsubscribes)
          .where(
            emails.length > 0
              ? or(inArray(emailUnsubscribes.profileId, part), inArray(emailUnsubscribes.email, emails))
              : inArray(emailUnsubscribes.profileId, part)
          )
      ),
      safe("reminder prefs", [] as { id: string }[], () =>
        db
          .select({ id: engagementPrefs.profileId })
          .from(engagementPrefs)
          .where(and(inArray(engagementPrefs.profileId, part), eq(engagementPrefs.remindersEnabled, false)))
      ),
      db
        .select({
          id: nudgeSends.id,
          profileId: nudgeSends.profileId,
          templateKey: nudgeSends.templateKey,
          channel: nudgeSends.channel,
          at: sql<Date>`coalesce(${nudgeSends.sentAt}, ${nudgeSends.createdAt})`.mapWith((v) => new Date(v as string)),
        })
        .from(nudgeSends)
        .where(
          and(
            inArray(nudgeSends.profileId, part),
            inArray(nudgeSends.status, ["SENT", "SENDING"]),
            or(
              gte(nudgeSends.createdAt, new Date(now.getTime() - 15 * DAY_MS)),
              and(eq(nudgeSends.templateKey, "inactive_30d"), gte(nudgeSends.createdAt, new Date(now.getTime() - 120 * DAY_MS)))
            )
          )
        ),
      safe("engagement sends", [] as { id: string; kind: string; at: Date }[], () =>
        db
          .select({ id: engagementSends.profileId, kind: engagementSends.kind, at: engagementSends.createdAt })
          .from(engagementSends)
          .where(and(inArray(engagementSends.profileId, part), gte(engagementSends.createdAt, new Date(now.getTime() - 7 * DAY_MS))))
      ),
      safe("activity hours", [] as Record<string, unknown>[], async () =>
        rowsOf(
          await db.execute(sql`
            select user_id, h, sum(n)::int as n from (
              select user_id, extract(hour from (created_at at time zone 'Asia/Kolkata'))::int as h, count(*)::int as n
              from user_behavior_events
              where user_id in ${idList(part)}
                and created_at > ${new Date(now.getTime() - 30 * DAY_MS).toISOString()}::timestamptz
              group by 1, 2
              union all
              select user_id, extract(hour from (created_at at time zone 'Asia/Kolkata'))::int as h, count(*)::int as n
              from streak_events
              where user_id in ${idList(part)}
                and created_at > ${new Date(now.getTime() - 60 * DAY_MS).toISOString()}::timestamptz
              group by 1, 2
            ) x group by 1, 2
          `)
        )
      ),
    ]);

    for (const r of web) pushable.add(r.id);
    for (const r of app) pushable.add(r.id);
    for (const u of unsubs) {
      if (u.profileId) unsubscribedIds.add(u.profileId);
      unsubscribedEmails.add(u.email);
    }
    for (const r of prefs) remindersOff.add(r.id);
    for (const s of sends) {
      if (exclude.has(s.id)) continue;
      addHistory(s.profileId, { templateKey: s.templateKey, channel: s.channel === "email" ? "email" : "push", at: s.at });
    }
    for (const e of engage) addHistory(e.id, { templateKey: `engagement:${e.kind}`, channel: "push", at: e.at });
    for (const a of activity) {
      const id = String(a.user_id);
      const h = Number(a.h);
      if (!(h >= 0 && h < 24)) continue;
      const hist = hours.get(id) ?? new Array(24).fill(0);
      hist[h] += Number(a.n) || 0;
      hours.set(id, hist);
    }

    // Campus activity since each student's last visit (only students away 20h+).
    if (needs.campusSinceVisit) {
      const awayIds = rows
        .filter((r) => part.includes(r.id) && r.lastSeenAt && now.getTime() - r.lastSeenAt.getTime() >= 20 * 3_600_000)
        .map((r) => r.id);
      if (awayIds.length > 0) {
        const res = await safe("posts since visit", [] as Record<string, unknown>[], async () =>
          rowsOf(
            await db.execute(sql`
              select u.id,
                count(p.id)::int as new_posts,
                count(p.id) filter (where p.type = 'CONFESSION')::int as new_confessions,
                count(distinct p.author_id)::int as posters
              from ${userProfiles} u
              join ${posts} p on p.institution_id = u.institution_id
                and p.status = 'PUBLISHED' and p.is_seeded = false
                and p.created_at > greatest(u.last_seen_at, ${lastSeenFloor.toISOString()}::timestamptz)
                and p.created_at < ${now.toISOString()}::timestamptz
                and p.author_id is distinct from u.id
              where u.id in ${idList(awayIds)}
              group by u.id
            `)
          )
        );
        for (const r of res) {
          const id = String(r.id);
          bump(id, "new_posts", Number(r.new_posts) || 0);
          bump(id, "new_confessions", Number(r.new_confessions) || 0);
          bump(id, "posters", Number(r.posters) || 0);
        }
      }
    }

    // Direct messages waiting 2h+ that arrived after the student was last seen.
    if (needs.chats) {
      const res = await safe("unread chats", [] as Record<string, unknown>[], async () =>
        rowsOf(
          await db.execute(sql`
            select cp.user_id, count(m.id)::int as n
            from conversation_participants cp
            join conversations c on c.id = cp.conversation_id and c.type = 'DIRECT'
            join messages m on m.conversation_id = cp.conversation_id
            join ${userProfiles} u on u.id = cp.user_id
            where cp.user_id in ${idList(part)}
              and cp.is_archived = false and cp.is_muted = false
              and m.sender_id <> cp.user_id
              and m.read_at is null
              and m.created_at < ${new Date(now.getTime() - 2 * 3_600_000).toISOString()}::timestamptz
              and m.created_at > ${new Date(now.getTime() - 14 * DAY_MS).toISOString()}::timestamptz
              and (cp.last_cleared_at is null or m.created_at > cp.last_cleared_at)
              and (u.last_seen_at is null or m.created_at > u.last_seen_at)
            group by cp.user_id
          `)
        )
      );
      for (const r of res) bump(String(r.user_id), "unread", Number(r.n) || 0);
    }

    if (needs.notifications) {
      const res = await safe("unread notifications", [] as Record<string, unknown>[], async () =>
        rowsOf(
          await db.execute(sql`
            select n.user_id, count(*)::int as n
            from ${notifications} n
            join ${userProfiles} u on u.id = n.user_id
            where n.user_id in ${idList(part)}
              and n.is_read = false and n.type <> 'REMINDER'
              and n.created_at > ${new Date(now.getTime() - 14 * DAY_MS).toISOString()}::timestamptz
              and (u.last_seen_at is null or n.created_at > u.last_seen_at)
            group by n.user_id
          `)
        )
      );
      for (const r of res) bump(String(r.user_id), "notifications", Number(r.n) || 0);
    }

    if (needs.asks) {
      const res = await safe("asks", [] as { id: string; n: number }[], () =>
        db
          .select({ id: askMessages.recipientId, n: sql<number>`count(*)::int` })
          .from(askMessages)
          .innerJoin(userProfiles, eq(userProfiles.id, askMessages.recipientId))
          .where(
            and(
              inArray(askMessages.recipientId, part),
              eq(askMessages.status, "RECEIVED"),
              gte(askMessages.createdAt, new Date(now.getTime() - 14 * DAY_MS)),
              or(isNull(userProfiles.lastSeenAt), sql`${askMessages.createdAt} > ${userProfiles.lastSeenAt}`)
            )
          )
          .groupBy(askMessages.recipientId)
      );
      for (const r of res) bump(r.id, "asks", Number(r.n) || 0);
    }

    if (needs.crushes) {
      const res = await safe("crushes", [] as { id: string; n: number }[], () =>
        db
          .select({ id: secretCrushes.targetId, n: sql<number>`count(*)::int` })
          .from(secretCrushes)
          .innerJoin(userProfiles, eq(userProfiles.id, secretCrushes.targetId))
          .where(
            and(
              inArray(secretCrushes.targetId, part),
              eq(secretCrushes.isMutual, false),
              gte(secretCrushes.createdAt, new Date(now.getTime() - 14 * DAY_MS)),
              or(isNull(userProfiles.lastSeenAt), sql`${secretCrushes.createdAt} > ${userProfiles.lastSeenAt}`)
            )
          )
          .groupBy(secretCrushes.targetId)
      );
      for (const r of res) bump(r.id, "crushes", Number(r.n) || 0);
    }

    // Streak at risk: qualified yesterday, nothing yet today. Only students seen in the last 2 days can qualify.
    if (needs.streak) {
      const recent = rows
        .filter((r) => part.includes(r.id) && r.lastSeenAt && now.getTime() - r.lastSeenAt.getTime() < 2 * DAY_MS)
        .map((r) => r.id);
      if (recent.length > 0) {
        const since = new Date(now.getTime() - 400 * DAY_MS).toISOString().slice(0, 10);
        const res = await safe("streaks", [] as { id: string; date: string }[], () =>
          db
            .select({ id: streakEvents.userId, date: streakEvents.localDate })
            .from(streakEvents)
            .where(and(inArray(streakEvents.userId, recent), gte(streakEvents.localDate, since)))
        );
        const byUser = new Map<string, string[]>();
        for (const r of res) byUser.set(r.id, [...(byUser.get(r.id) ?? []), r.date]);
        const yesterday = getYesterdayDateString(ist.date);
        for (const [id, dates] of byUser) {
          if (dates.includes(ist.date) || !dates.includes(yesterday)) continue;
          const len = calculateCurrentStreakFromDates(dates, ist.date).currentStreak;
          if (len > 0) streakLen.set(id, len);
        }
      }
    }

    // ── New members (up to 7 days old) ──
    const ageOf = (r: CandidateRow) => (now.getTime() - r.createdAt.getTime()) / 3_600_000;
    const partRows = rows.filter((r) => part.includes(r.id));

    // The next unfinished lecture of their most recently touched unfinished course.
    const resumeIds = needs.courseResume ? partRows.filter((r) => ageOf(r) >= 18 && ageOf(r) < 48).map((r) => r.id) : [];
    if (resumeIds.length > 0) {
      const res = await safe("course resume", [] as Record<string, unknown>[], async () =>
        rowsOf(
          await db.execute(sql`
            select distinct on (e.profile_id) e.profile_id, c.title, c.slug, nx.id as lecture_id, nx.num
            from course_enrollments e
            join courses c on c.id = e.course_id and c.status = 'PUBLISHED'
            cross join lateral (
              select x.id, x.num from (
                select l.id, row_number() over (order by s.position, l.position, l.id)::int as num,
                  exists (select 1 from course_lecture_progress lp
                          where lp.lecture_id = l.id and lp.profile_id = e.profile_id and lp.completed) as done
                from course_lectures l join course_sections s on s.id = l.section_id
                where l.course_id = e.course_id
              ) x where not x.done order by x.num limit 1
            ) nx
            where e.profile_id in ${idList(resumeIds)} and e.completed_at is null
            order by e.profile_id, e.updated_at desc
          `)
        )
      );
      for (const r of res) {
        const id = String(r.profile_id);
        const title = cleanCourseTitle(r.title as string | null);
        const num = Number(r.num) || 0;
        if (!title || num < 1 || !r.slug || !r.lecture_id) continue;
        bump(id, "lecture_num", num);
        setText(id, "course", title);
        setUrl(id, "day1_course_resume", `/learn/${encodeURIComponent(String(r.slug))}/${encodeURIComponent(String(r.lecture_id))}`);
      }
    }

    const weekIds = partRows.filter((r) => ageOf(r) >= 6 && ageOf(r) < 7 * 24).map((r) => r.id);

    // Replies, comments and mentions from real people since their last visit, plus
    // comments on their @campusloop welcome post (those notify the post's author,
    // not them). A welcome-post comment that mentions them is counted once.
    if (needs.replies && weekIds.length > 0) {
      const res = await safe("new member replies", [] as Record<string, unknown>[], async () =>
        rowsOf(
          await db.execute(sql`
            select u.id,
              (select count(*)::int from ${notifications} n
                 join ${userProfiles} a on a.id = n.actor_id
                 where n.user_id = u.id and n.type in ('REPLY', 'COMMENT', 'MENTION')
                   and n.created_at > coalesce(u.last_seen_at, u.created_at)
                   and n.actor_id <> u.id and not a.is_seeded and not a.is_ai and a.username <> ${OFFICIAL_USERNAME})
              +
              (select count(*)::int from welcome_dms w
                 join ${comments} cm on cm.post_id = w.message_id and cm.status = 'PUBLISHED'
                 join ${userProfiles} a on a.id = cm.author_id
                 where w.user_id = u.id and w.sender = 'welcome_post'
                   and cm.created_at > coalesce(u.last_seen_at, u.created_at)
                   and cm.author_id <> u.id and not a.is_seeded and not a.is_ai and a.username <> ${OFFICIAL_USERNAME}
                   and position(lower('@' || u.username) in lower(cm.body)) = 0) as n
            from ${userProfiles} u
            where u.id in ${idList(weekIds)}
          `)
        )
      );
      for (const r of res) bump(String(r.id), "replies", Number(r.n) || 0);
    }

    // Answers from real people to their course questions since their last visit.
    if (needs.qaAnswers && weekIds.length > 0) {
      const res = await safe("qa answers", [] as Record<string, unknown>[], async () =>
        rowsOf(
          await db.execute(sql`
            select q.profile_id, count(a.id)::int as n,
              (array_agg(c.title order by a.created_at desc))[1] as title,
              (array_agg(c.slug order by a.created_at desc))[1] as slug
            from course_answers a
            join course_questions q on q.id = a.question_id
            join courses c on c.id = q.course_id
            join ${userProfiles} u on u.id = q.profile_id
            join ${userProfiles} ans on ans.id = a.profile_id
            where q.profile_id in ${idList(weekIds)}
              and a.profile_id <> q.profile_id and not ans.is_seeded and not ans.is_ai
              and a.created_at > coalesce(u.last_seen_at, u.created_at)
            group by q.profile_id
          `)
        )
      );
      for (const r of res) {
        const id = String(r.profile_id);
        bump(id, "qa_answers", Number(r.n) || 0);
        const title = cleanCourseTitle(r.title as string | null);
        if (title) setText(id, "qa_course", title);
        if (r.slug) setUrl(id, "qa_answered", `/learn/${encodeURIComponent(String(r.slug))}`);
      }
    }

    // Real members at the same (real) college who joined after them.
    const day2Ids = needs.classmates
      ? partRows
          .filter((r) => ageOf(r) >= 36 && ageOf(r) < 72)
          .filter((r) => !needsCollegePrompt({ institutionId: r.institutionId, institution: { slug: r.institutionSlug } }))
          .map((r) => r.id)
      : [];
    if (day2Ids.length > 0) {
      const res = await safe("classmates joined", [] as Record<string, unknown>[], async () =>
        rowsOf(
          await db.execute(sql`
            select u.id, count(m.id)::int as n
            from ${userProfiles} u
            join ${userProfiles} m on m.institution_id = u.institution_id and m.id <> u.id and m.created_at > u.created_at
              and m.status = 'ACTIVE' and not m.is_seeded and not m.is_ai
            where u.id in ${idList(day2Ids)}
            group by u.id
          `)
        )
      );
      for (const r of res) bump(String(r.id), "classmates_new", Number(r.n) || 0);
    }

    if (needs.posted) {
      const res = await safe("has posted", [] as { id: string | null }[], () =>
        db.selectDistinct({ id: posts.authorId }).from(posts).where(inArray(posts.authorId, part))
      );
      for (const r of res) if (r.id) posted.add(r.id);
    }
  }

  // Per-college counts.
  const instCounts = new Map<string, Record<string, number>>();
  if (needs.institution) {
    const instIds = [...new Set(rows.map((r) => r.institutionId))];
    const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
    const dayEnd = new Date(dayStart.getTime() + DAY_MS);
    const set = (id: string, key: string, n: number) => {
      const c = instCounts.get(id) ?? {};
      c[key] = n;
      instCounts.set(id, c);
    };
    for (const part of chunks(instIds)) {
      const [postsWeek, eventsWeek, eventsToday, members, birthdays] = await Promise.all([
        safe("posts this week", [] as { id: string | null; n: number }[], () =>
          db
            .select({ id: posts.institutionId, n: sql<number>`count(*)::int` })
            .from(posts)
            .where(
              and(
                inArray(posts.institutionId, part),
                eq(posts.status, "PUBLISHED"),
                eq(posts.isSeeded, false),
                gte(posts.createdAt, weekAgo),
                lt(posts.createdAt, now)
              )
            )
            .groupBy(posts.institutionId)
        ),
        safe("events this week", [] as { id: string | null; n: number }[], () =>
          db
            .select({ id: events.institutionId, n: sql<number>`count(*)::int` })
            .from(events)
            .where(
              and(
                inArray(events.institutionId, part),
                eq(events.status, "PUBLISHED"),
                gte(events.startDate, now),
                lt(events.startDate, new Date(now.getTime() + 7 * DAY_MS))
              )
            )
            .groupBy(events.institutionId)
        ),
        safe("events today", [] as { id: string | null; n: number }[], () =>
          db
            .select({ id: events.institutionId, n: sql<number>`count(*)::int` })
            .from(events)
            .where(
              and(inArray(events.institutionId, part), eq(events.status, "PUBLISHED"), gte(events.startDate, now), lt(events.startDate, dayEnd))
            )
            .groupBy(events.institutionId)
        ),
        safe("new members", [] as { id: string; n: number }[], () =>
          db
            .select({ id: userProfiles.institutionId, n: sql<number>`count(*)::int` })
            .from(userProfiles)
            .where(and(inArray(userProfiles.institutionId, part), ...realUserConditions(), gte(userProfiles.createdAt, weekAgo)))
            .groupBy(userProfiles.institutionId)
        ),
        safe("birthdays", [] as { id: string; n: number }[], () =>
          db
            .select({ id: userProfiles.institutionId, n: sql<number>`count(*)::int` })
            .from(userProfiles)
            .where(
              and(
                inArray(userProfiles.institutionId, part),
                ...realUserConditions(),
                eq(userProfiles.isDobPrivate, false),
                sql`to_char(to_date(${userProfiles.dob}, 'YYYY-MM-DD'), 'MM-DD') = ${ist.monthDay}`,
                sql`${userProfiles.dob} ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'`
              )
            )
            .groupBy(userProfiles.institutionId)
        ),
      ]);
      for (const r of postsWeek) if (r.id) set(r.id, "posts_week", Number(r.n));
      for (const r of eventsWeek) if (r.id) set(r.id, "events_week", Number(r.n));
      for (const r of eventsToday) if (r.id) set(r.id, "events_today", Number(r.n));
      for (const r of members) set(r.id, "new_members", Number(r.n));
      for (const r of birthdays) set(r.id, "birthdays_today", Number(r.n));
    }
  }

  // Season progress, for a bounded number of recently active students.
  const season = needs.season ? await safe("season", null, async () => (await getServerSeason(now)).season) : null;
  const seasonInfo = new Map<string, { left: number; done: number }>();
  if (season) {
    const recent = rows
      .filter((r) => r.onboardingCompleted && r.lastSeenAt && now.getTime() - r.lastSeenAt.getTime() < 14 * DAY_MS)
      .slice(0, opts.seasonLimit ?? 150);
    for (const r of recent) {
      const progress = await safe("season counts", null, async () => challengeProgress(season, await getSeasonCounts(r.id, season)));
      if (!progress) continue;
      const done = progress.filter((p) => p.done).length;
      seasonInfo.set(r.id, { left: progress.length - done, done });
    }
  }
  const seasonDaysLeft = season ? daysLeft(season, now) : 0;

  const globalHours = new Array(24).fill(0);
  for (const hist of hours.values()) for (let h = 0; h < 24; h++) globalHours[h] += hist[h];

  const stats = new Map<string, UserNudgeStats>();
  for (const r of rows) {
    const c = counts.get(r.id) ?? {};
    const inst = instCounts.get(r.institutionId) ?? {};
    const notPicked = needsCollegePrompt({ institutionId: r.institutionId, institution: { slug: r.institutionSlug } });
    const birthdayToday = Boolean(r.dob && /^\d{4}-\d{2}-\d{2}$/.test(r.dob) && r.dob.slice(5) === ist.monthDay);
    const joinedThisWeek = now.getTime() - r.createdAt.getTime() < 7 * DAY_MS;
    const email = r.email?.trim().toLowerCase() ?? "";
    const s = seasonInfo.get(r.id);
    const streak = streakLen.get(r.id) ?? 0;

    stats.set(r.id, {
      profileId: r.id,
      vars: {
        first_name: cleanFirstName(firstNameFrom(r.officialName, r.displayName)),
        college: notPicked || !r.institutionName ? null : campusShortName(r.institutionName),
        season: season?.name ?? null,
        days_away: Math.floor((now.getTime() - (r.lastSeenAt ?? r.createdAt).getTime()) / DAY_MS),
        new_posts: notPicked ? 0 : (c.new_posts ?? 0),
        new_confessions: notPicked ? 0 : (c.new_confessions ?? 0),
        posters: notPicked ? 0 : (c.posters ?? 0),
        unread: c.unread ?? 0,
        notifications: c.notifications ?? 0,
        asks: c.asks ?? 0,
        crushes: c.crushes ?? 0,
        streak,
        challenges_left: s && s.done >= 1 ? s.left : 0,
        season_days_left: s && s.left > 0 ? seasonDaysLeft : 0,
        // College-level numbers are meaningless on the placeholder campus.
        posts_week: notPicked ? 0 : (inst.posts_week ?? 0),
        events_week: notPicked ? 0 : (inst.events_week ?? 0),
        events_today: notPicked ? 0 : (inst.events_today ?? 0),
        new_members: notPicked ? 0 : Math.max(0, (inst.new_members ?? 0) - (joinedThisWeek ? 1 : 0)),
        birthdays_today: notPicked
          ? 0
          : Math.max(0, (inst.birthdays_today ?? 0) - (birthdayToday && !r.isDobPrivate ? 1 : 0)),
        lecture_num: c.lecture_num ?? 0,
        replies: c.replies ?? 0,
        qa_answers: c.qa_answers ?? 0,
        classmates_new: notPicked ? 0 : (c.classmates_new ?? 0),
        course: texts.get(r.id)?.course ?? null,
        qa_course: texts.get(r.id)?.qa_course ?? null,
      },
      urls: urls.get(r.id),
      lastSeenAt: r.lastSeenAt,
      createdAt: r.createdAt,
      onboardingCompleted: r.onboardingCompleted,
      verified: isCollegeVerifiedUser({ ...r }),
      collegeNotPicked: notPicked,
      birthdayToday,
      streakAtRisk: streak > 0,
      hasPosted: posted.has(r.id),
      pushable: pushable.has(r.id),
      emailable: isDeliverableEmail(r.email) && !unsubscribedIds.has(r.id) && !unsubscribedEmails.has(email),
      remindersEnabled: !remindersOff.has(r.id),
      history: history.get(r.id) ?? [],
      activeHours: hours.get(r.id),
    });
  }

  return { stats, globalHours };
}
