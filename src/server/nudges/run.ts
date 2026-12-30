import "server-only";

import { and, eq, gte, inArray, isNotNull, or, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { institutions, userProfiles } from "@/server/db/schema";
import { type NudgeSend, nudgeSends } from "@/server/db/schema/nudges";
import type { CampaignContent } from "@/lib/email-campaigns/render";
import { safeUrl } from "@/lib/email-campaigns/render";
import {
  type ArmStats,
  type AutopilotMode,
  armKey,
  autopilotMode,
  capBlocker,
  isQuietMinute,
  istInfo,
  mulberry32,
  type NudgeChannel,
  type NudgePlan,
  planNudge,
  shouldPauseTrigger,
  type TriggerHealth,
  NEW_MEMBER_MAX_DAYS,
  templatesForMode,
  type UserNudgeStats,
  windowOpen,
} from "@/lib/nudges/engine";
import { COURSE_BACK_DAYS } from "@/lib/nudges/course-templates";
import { deliverEmail, deliverPush } from "./send";
import { releaseStudyReminders } from "./study-plan-server";
import { claimAutopilotRun, getNudgeSettings, type StoredNudgeSettings, saveNudgeConfig } from "./settings";
import {
  type CandidateRow,
  candidateColumns,
  loadCandidatesByIds,
  loadNudgeStats,
  needsFor,
  realUserConditions,
} from "./stats";
import { fillVariables, NUDGE_TEMPLATES, TEMPLATE_BY_KEY } from "@/lib/nudges/templates";

type Db = ReturnType<typeof getDb>;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** Per-run ceilings on top of the daily caps, to stay inside one Worker request. */
const RUN_MAX_PUSH = 400;
const RUN_MAX_EMAIL = 60;
const MAX_CANDIDATES = 2500;
const SEND_CONCURRENCY = 8;
const TIME_BUDGET_MS = 25_000;

export function isMissingNudgeTable(error: unknown): boolean {
  const e = error as { code?: string; message?: string; cause?: { code?: string; message?: string } } | null;
  return (
    e?.code === "42P01" ||
    e?.cause?.code === "42P01" ||
    /nudge_sends.*does not exist/i.test(String(e?.message ?? e?.cause?.message ?? ""))
  );
}

function bump(map: Record<string, number>, key: string) {
  map[key] = (map[key] ?? 0) + 1;
}

export interface PlannedNudge {
  profileId: string;
  templateKey: string;
  variant: string;
  channel: NudgeChannel;
  title: string;
  body: string;
}

export interface AutopilotResult {
  ok: boolean;
  dryRun: boolean;
  ran: boolean;
  /** "all": the main autopilot. "new_members": only the always-on templates (new members, unfinished courses). */
  mode: AutopilotMode | null;
  reason?: string;
  istTime: string;
  openTemplates: string[];
  considered: number;
  planned: PlannedNudge[];
  plannedCount: number;
  sent: { push: number; email: number };
  failed: number;
  skipped: Record<string, number>;
  caps: { push: { cap: number; usedToday: number }; email: { cap: number; usedToday: number } };
  paused: string[];
  error?: string;
}

// ─── Learning inputs ─────────────────────────────────────────────────────

/** Matured sends and successes per template variant over the last 90 days. */
export async function loadArms(db: Db, now: Date): Promise<Record<string, ArmStats>> {
  const matured = sql`(${nudgeSends.sentAt} < ${new Date(now.getTime() - 48 * HOUR_MS).toISOString()}::timestamptz or ${nudgeSends.cameBackAt} is not null or ${nudgeSends.clickedAt} is not null)`;
  const rows = await db
    .select({
      templateKey: nudgeSends.templateKey,
      variant: nudgeSends.variant,
      sends: sql<number>`count(*) filter (where ${matured})::int`,
      successes: sql<number>`count(*) filter (where ${nudgeSends.cameBackAt} is not null or ${nudgeSends.clickedAt} is not null)::int`,
    })
    .from(nudgeSends)
    .where(
      and(
        eq(nudgeSends.status, "SENT"),
        isNotNull(nudgeSends.variant),
        gte(nudgeSends.sentAt, new Date(now.getTime() - 90 * DAY_MS))
      )
    )
    .groupBy(nudgeSends.templateKey, nudgeSends.variant);
  const arms: Record<string, ArmStats> = {};
  for (const r of rows) {
    if (!r.variant) continue;
    arms[armKey(r.templateKey, r.variant)] = { sends: Number(r.sends), successes: Math.min(Number(r.successes), Number(r.sends)) };
  }
  return arms;
}

/**
 * Fills in outcomes for sends from the last ~2 days:
 * came back (seen within 48h), unsubscribed from email, or turned reminders off.
 */
export async function backfillOutcomes(db: Db, now: Date): Promise<{ cameBack: number; unsubscribed: number }> {
  const since = new Date(now.getTime() - 50 * HOUR_MS).toISOString();
  const res1 = await db.execute(sql`
    update nudge_sends n set came_back_at = u.last_seen_at, updated_at = now()
    from user_profiles u
    where n.profile_id = u.id and n.status = 'SENT' and n.came_back_at is null
      and n.sent_at > ${since}::timestamptz
      and u.last_seen_at > n.sent_at and u.last_seen_at <= n.sent_at + interval '48 hours'
  `);
  const res2 = await db.execute(sql`
    update nudge_sends n set unsubscribed_at = e.created_at, updated_at = now()
    from email_unsubscribes e
    where n.channel = 'email' and n.status = 'SENT' and n.unsubscribed_at is null
      and e.profile_id = n.profile_id
      and n.sent_at > ${since}::timestamptz
      and e.created_at > n.sent_at and e.created_at <= n.sent_at + interval '48 hours'
  `);
  let pushOff = 0;
  try {
    const res3 = await db.execute(sql`
      update nudge_sends n set unsubscribed_at = p.updated_at, updated_at = now()
      from engagement_prefs p
      where n.channel = 'push' and n.status = 'SENT' and n.unsubscribed_at is null
        and p.profile_id = n.profile_id and p.reminders_enabled = false
        and n.sent_at > ${since}::timestamptz
        and p.updated_at > n.sent_at and p.updated_at <= n.sent_at + interval '48 hours'
    `);
    pushOff = Number((res3 as { rowCount?: number }).rowCount ?? 0);
  } catch {
    // engagement_prefs missing: nothing to attribute.
  }
  return {
    cameBack: Number((res1 as { rowCount?: number }).rowCount ?? 0),
    unsubscribed: Number((res2 as { rowCount?: number }).rowCount ?? 0) + pushOff,
  };
}

/** Per-template health over the last 7 matured days vs the 28 days before. */
export async function loadTriggerHealth(
  db: Db,
  now: Date,
  resumed: Record<string, string> = {}
): Promise<{ health: TriggerHealth[]; globalRecentRate: number }> {
  const recentEnd = new Date(now.getTime() - 48 * HOUR_MS);
  const recentStart = new Date(recentEnd.getTime() - 7 * DAY_MS);
  const baseStart = new Date(recentStart.getTime() - 28 * DAY_MS);
  const rows = await db
    .select({
      templateKey: nudgeSends.templateKey,
      sentAt: nudgeSends.sentAt,
      returned: sql<boolean>`(${nudgeSends.cameBackAt} is not null or ${nudgeSends.clickedAt} is not null)`,
      unsub: sql<boolean>`(${nudgeSends.unsubscribedAt} is not null)`,
    })
    .from(nudgeSends)
    .where(and(eq(nudgeSends.status, "SENT"), gte(nudgeSends.sentAt, baseStart), sql`${nudgeSends.sentAt} < ${recentEnd.toISOString()}::timestamptz`));

  const by = new Map<string, TriggerHealth>();
  let gSends = 0;
  let gReturns = 0;
  for (const r of rows) {
    if (!r.sentAt || !TEMPLATE_BY_KEY[r.templateKey]) continue;
    const resumedAt = resumed[r.templateKey] ? Date.parse(resumed[r.templateKey]) : 0;
    const h =
      by.get(r.templateKey) ??
      ({ templateKey: r.templateKey, recentSends: 0, recentReturns: 0, recentUnsubs: 0, baselineSends: 0, baselineReturns: 0 } as TriggerHealth);
    if (r.sentAt >= recentStart) {
      gSends++;
      if (r.returned) gReturns++;
      if (r.sentAt.getTime() >= resumedAt) {
        h.recentSends++;
        if (r.returned) h.recentReturns++;
        if (r.unsub) h.recentUnsubs++;
      }
    } else {
      h.baselineSends++;
      if (r.returned) h.baselineReturns++;
    }
    by.set(r.templateKey, h);
  }
  return { health: [...by.values()], globalRecentRate: gSends > 0 ? gReturns / gSends : 0 };
}

async function alertTelegram(html: string): Promise<void> {
  if (process.env.NUDGES_TELEGRAM_ALERTS === "false") return;
  try {
    const { sendAdminLog } = await import("@/server/telegram/admin-log");
    await sendAdminLog(html, { bypassRateLimit: true });
  } catch (error) {
    console.warn("[nudges] telegram alert failed:", error);
  }
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Pauses unhealthy triggers (see shouldPauseTrigger) and alerts the admin logs group. */
export async function pruneTriggers(db: Db, settings: StoredNudgeSettings, now: Date, dryRun: boolean): Promise<string[]> {
  const { health, globalRecentRate } = await loadTriggerHealth(db, now, settings.resumed);
  const toPause: { key: string; reason: string }[] = [];
  for (const h of health) {
    if (settings.paused[h.templateKey]) continue;
    const verdict = shouldPauseTrigger(h, globalRecentRate);
    if (verdict.pause) toPause.push({ key: h.templateKey, reason: verdict.reason });
  }
  if (toPause.length === 0 || dryRun) return toPause.map((p) => p.key);

  const next: StoredNudgeSettings = { ...settings, paused: { ...settings.paused } };
  for (const p of toPause) next.paused[p.key] = { at: now.toISOString(), reason: p.reason, by: "auto" };
  await saveNudgeConfig(db, next);
  for (const p of toPause) {
    const name = TEMPLATE_BY_KEY[p.key]?.name ?? p.key;
    console.warn(`[nudges] auto-paused ${p.key}: ${p.reason}`);
    await alertTelegram(
      `⏸️ <b>Nudge autopilot paused a trigger</b>\n<b>${escapeHtml(name)}</b> (<code>${escapeHtml(p.key)}</code>)\n${escapeHtml(p.reason)}\nResume it at https://campusloop.space/admin/nudges`
    );
  }
  return toPause.map((p) => p.key);
}

// ─── Sending ─────────────────────────────────────────────────────────────

interface Job {
  row: CandidateRow;
  stats: UserNudgeStats;
  plan: Extract<NudgePlan, { ok: true }>;
}

function emailVars(stats: UserNudgeStats) {
  return { first_name: stats.vars.first_name ?? null, college: stats.vars.college ?? null, username: null } as const;
}

function emailContentOf(plan: Extract<NudgePlan, { ok: true }>): CampaignContent | null {
  const e = plan.rendered.email;
  if (!e) return null;
  return { subject: e.subject, preheader: e.preheader, heading: e.heading, body: e.body, buttonLabel: e.buttonLabel, buttonUrl: e.buttonUrl };
}

/** Delivers one planned nudge to an existing nudge_sends row and records the outcome. */
async function deliverToRow(db: Db, sendId: string, job: Job, now: Date): Promise<boolean> {
  const { plan, row, stats } = job;
  const ist = istInfo(now);
  try {
    if (plan.channel === "push") {
      await deliverPush(db, {
        sendId,
        profileId: row.id,
        templateKey: plan.template.key,
        title: plan.rendered.title,
        body: plan.rendered.body,
        url: plan.url,
      });
    } else {
      const content = emailContentOf(plan);
      if (!content || !row.email) throw new Error("No email content or address");
      const res = await deliverEmail({ sendId, profileId: row.id, email: row.email, content, vars: emailVars(stats) });
      if (!res.ok) throw new Error(res.error);
    }
    await db
      .update(nudgeSends)
      .set({ status: "SENT", sentAt: new Date(), sendHour: ist.hour, error: null })
      .where(eq(nudgeSends.id, sendId));
    return true;
  } catch (error) {
    await db
      .update(nudgeSends)
      .set({ status: "FAILED", error: (error instanceof Error ? error.message : String(error)).slice(0, 300) })
      .where(eq(nudgeSends.id, sendId));
    return false;
  }
}

async function inWaves<T>(items: T[], startedAt: number, fn: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += SEND_CONCURRENCY) {
    if (Date.now() - startedAt > TIME_BUDGET_MS) break;
    await Promise.all(items.slice(i, i + SEND_CONCURRENCY).map(fn));
  }
}

async function usedToday(db: Db, date: string): Promise<{ push: number; email: number }> {
  const rows = await db
    .select({ channel: nudgeSends.channel, n: sql<number>`count(*)::int` })
    .from(nudgeSends)
    .where(and(eq(nudgeSends.source, "autopilot"), eq(nudgeSends.localDate, date), inArray(nudgeSends.status, ["SENT", "SENDING"])))
    .groupBy(nudgeSends.channel);
  const out = { push: 0, email: 0 };
  for (const r of rows) if (r.channel === "push" || r.channel === "email") out[r.channel] = Number(r.n);
  return out;
}

/** Seed from the IST date and hour, so a dry run and the real run at the same hour agree. */
function seedFor(now: Date): number {
  const ist = istInfo(now);
  let h = 2166136261;
  for (const ch of `${ist.date}:${ist.hour}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** Has an unfinished course and last opened one inside the reminder days. */
function stoppedMidCourse(now: Date) {
  const from = new Date(now.getTime() - COURSE_BACK_DAYS.last[1] * DAY_MS).toISOString();
  const to = new Date(now.getTime() - COURSE_BACK_DAYS.first[0] * DAY_MS).toISOString();
  return sql`exists (
    select 1 from course_enrollments ce
    where ce.profile_id = ${userProfiles.id} and ce.completed_at is null
      and ce.updated_at between ${from}::timestamptz and ${to}::timestamptz
  )`;
}

// ─── Autopilot ───────────────────────────────────────────────────────────

export async function runAutopilot({
  now = new Date(),
  dryRun = false,
  force = false,
  seed,
  mode: requestedMode,
}: { now?: Date; dryRun?: boolean; force?: boolean; seed?: number; mode?: AutopilotMode } = {}): Promise<AutopilotResult> {
  const db = getDb();
  const ist = istInfo(now);
  const settings = await getNudgeSettings(db);
  const mode = autopilotMode(settings, dryRun, requestedMode);
  const result: AutopilotResult = {
    ok: true,
    dryRun,
    ran: false,
    mode,
    istTime: `${ist.date} ${String(ist.hour).padStart(2, "0")}:${String(ist.minute % 60).padStart(2, "0")} IST`,
    openTemplates: [],
    considered: 0,
    planned: [],
    plannedCount: 0,
    sent: { push: 0, email: 0 },
    failed: 0,
    skipped: {},
    caps: { push: { cap: settings.pushDailyCap, usedToday: 0 }, email: { cap: settings.emailDailyCap, usedToday: 0 } },
    paused: Object.keys(settings.paused),
  };

  try {
    await db.select({ id: nudgeSends.id }).from(nudgeSends).limit(1);
  } catch (error) {
    if (isMissingNudgeTable(error)) return { ...result, ok: false, error: "nudge_sends is missing. Apply drizzle/manual/0021_nudges.sql." };
    throw error;
  }

  if (!dryRun) {
    await backfillOutcomes(db, now).catch((e) => console.error("[nudges] backfill failed:", e));
  }

  if (!mode) return { ...result, reason: "autopilot_off" };

  if (settings.autopilot || mode === "new_members") {
    const newlyPaused = await pruneTriggers(db, settings, now, dryRun).catch((e) => {
      console.error("[nudges] pruning failed:", e);
      return [] as string[];
    });
    for (const key of newlyPaused) {
      if (!dryRun) settings.paused[key] = { at: now.toISOString(), reason: "auto", by: "auto" };
      if (!result.paused.includes(key)) result.paused.push(key);
    }
  }

  if (!dryRun && !force && !(await claimAutopilotRun(db, now))) return { ...result, reason: "ran_recently" };
  result.ran = true;

  const open = templatesForMode(mode).filter(
    (t) => !settings.disabledTemplates.includes(t.key) && !settings.paused[t.key] && windowOpen(t, now, settings)
  );
  result.openTemplates = open.map((t) => t.key);
  if (open.length === 0) return { ...result, reason: "no_open_windows" };

  const used = await usedToday(db, ist.date);
  result.caps.push.usedToday = used.push;
  result.caps.email.usedToday = used.email;
  let pushLeft = Math.max(0, Math.min(settings.pushDailyCap - used.push, RUN_MAX_PUSH));
  let emailLeft = settings.emailEnabled ? Math.max(0, Math.min(settings.emailDailyCap - used.email, RUN_MAX_EMAIL)) : 0;
  if (pushLeft === 0 && emailLeft === 0) return { ...result, reason: "daily_caps_reached" };

  const rows: CandidateRow[] = await db
    .select(candidateColumns)
    .from(userProfiles)
    .leftJoin(institutions, eq(institutions.id, userProfiles.institutionId))
    .where(
      and(
        ...realUserConditions(),
        mode === "new_members"
          ? or(
              gte(userProfiles.createdAt, new Date(now.getTime() - NEW_MEMBER_MAX_DAYS * DAY_MS)),
              stoppedMidCourse(now)
            )
          : or(
              gte(userProfiles.lastSeenAt, new Date(now.getTime() - 46 * DAY_MS)),
              gte(userProfiles.createdAt, new Date(now.getTime() - 31 * DAY_MS))
            )
      )
    )
    // A different, fair slice every day when there are more students than one run can look at.
    .orderBy(sql`md5(${userProfiles.id} || ${ist.date})`)
    .limit(MAX_CANDIDATES);
  result.considered = rows.length;
  if (rows.length === 0) return result;

  const { stats, globalHours } = await loadNudgeStats(db, rows, { now, needs: needsFor(open) });
  const arms = await loadArms(db, now);
  const rng = mulberry32(seed ?? seedFor(now));

  const jobs: Job[] = [];
  for (const row of rows) {
    const s = stats.get(row.id);
    if (!s) continue;
    if (pushLeft === 0 && emailLeft === 0) {
      bump(result.skipped, "global_cap");
      continue;
    }
    const plan = planNudge(s, {
      now,
      settings,
      arms,
      rng,
      globalHours,
      channels: { push: pushLeft > 0, email: emailLeft > 0 },
      templates: open,
    });
    if (!plan.ok) {
      bump(result.skipped, plan.reason);
      continue;
    }
    if (plan.channel === "push") pushLeft--;
    else emailLeft--;
    jobs.push({ row, stats: s, plan });
  }

  result.plannedCount = jobs.length;
  result.planned = jobs.map((j) => ({
    profileId: j.row.id,
    templateKey: j.plan.template.key,
    variant: j.plan.variant,
    channel: j.plan.channel,
    title: j.plan.rendered.title,
    body: j.plan.rendered.body,
  }));
  if (dryRun) return result;

  const startedAt = Date.now();
  await inWaves(jobs, startedAt, async (job) => {
    const [claimed] = await db
      .insert(nudgeSends)
      .values({
        profileId: job.row.id,
        templateKey: job.plan.template.key,
        variant: job.plan.variant,
        channel: job.plan.channel,
        source: "autopilot",
        status: "SENDING",
        localDate: ist.date,
        title: job.plan.rendered.title,
        body: job.plan.rendered.body,
        url: job.plan.url,
        content: job.plan.channel === "email" ? (emailContentOf(job.plan) as unknown as Record<string, unknown>) : null,
      })
      .onConflictDoNothing()
      .returning({ id: nudgeSends.id });
    if (!claimed) {
      bump(result.skipped, "already_sent");
      return;
    }
    const ok = await deliverToRow(db, claimed.id, job, now);
    if (ok) result.sent[job.plan.channel]++;
    else result.failed++;
  });

  return result;
}

// ─── Manual queue ────────────────────────────────────────────────────────

export interface CustomNudgeContent {
  title: string;
  body: string;
  url: string;
  email?: { subject: string; preheader: string; heading: string; body: string; buttonLabel: string } | null;
}

export interface DrainResult {
  ok: boolean;
  deferred?: string;
  claimed: number;
  sent: number;
  failed: number;
  skipped: number;
  staleFailed: number;
}

function customPlanContent(content: CustomNudgeContent, stats: UserNudgeStats) {
  const vars = { first_name: stats.vars.first_name, college: stats.vars.college };
  return {
    title: fillVariables(content.title, vars).slice(0, 120),
    body: fillVariables(content.body, vars).slice(0, 240),
  };
}

/**
 * Sends queued manual nudges. Quiet hours defer the whole queue. Every row is
 * re-checked at send time: real active account, reminders on / not
 * unsubscribed, per-student caps, 14-day dedupe and real counts for templates.
 */
export async function drainNudgeQueue({
  now = new Date(),
  maxRows = 200,
  budgetMs = TIME_BUDGET_MS,
}: { now?: Date; maxRows?: number; budgetMs?: number } = {}): Promise<DrainResult> {
  const db = getDb();
  const result: DrainResult = { ok: true, claimed: 0, sent: 0, failed: 0, skipped: 0, staleFailed: 0 };
  const settings = await getNudgeSettings(db);
  const ist = istInfo(now);
  if (isQuietMinute(ist.minute, settings)) return { ...result, deferred: "quiet_hours" };

  const stale = await db
    .update(nudgeSends)
    .set({ status: "FAILED", error: "Interrupted while sending; not retried in case it was delivered" })
    .where(and(eq(nudgeSends.status, "SENDING"), sql`${nudgeSends.updatedAt} < ${new Date(now.getTime() - 15 * 60_000).toISOString()}::timestamptz`))
    .returning({ id: nudgeSends.id });
  result.staleFailed = stale.length;

  await releaseStudyReminders(db, now).catch((e) => console.error("[nudges] study reminders failed:", e));

  const res = await db.execute(sql`
    update nudge_sends as r set status = 'SENDING', updated_at = now()
    where r.id in (
      select q.id from nudge_sends as q where q.status = 'QUEUED'
      order by q.created_at, q.id limit ${maxRows} for update skip locked
    ) and r.status = 'QUEUED'
    returning r.id
  `);
  const ids = ((res as unknown as { rows?: { id: string }[] }).rows ?? []).map((r) => r.id);
  result.claimed = ids.length;
  if (ids.length === 0) return result;

  const claimed: NudgeSend[] = await db.select().from(nudgeSends).where(inArray(nudgeSends.id, ids));
  const candidates = await loadCandidatesByIds(db, [...new Set(claimed.map((r) => r.profileId))]);
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const templates = [...new Set(claimed.map((r) => r.templateKey))].map((k) => TEMPLATE_BY_KEY[k]).filter(Boolean);
  const { stats } = await loadNudgeStats(db, candidates, { now, needs: needsFor(templates), excludeSendIds: ids });
  const arms = await loadArms(db, now);
  const rng = mulberry32(seedFor(now) ^ 0x9e3779b9);
  const startedAt = Date.now();

  const skip = async (id: string, reason: string) => {
    result.skipped++;
    await db.update(nudgeSends).set({ status: "SKIPPED", error: reason }).where(eq(nudgeSends.id, id));
  };

  for (let i = 0; i < claimed.length; i += SEND_CONCURRENCY) {
    if (Date.now() - startedAt > budgetMs) {
      // Hand the rest back to the queue for the next run.
      const rest = claimed.slice(i).map((r) => r.id);
      await db.update(nudgeSends).set({ status: "QUEUED" }).where(and(inArray(nudgeSends.id, rest), eq(nudgeSends.status, "SENDING")));
      break;
    }
    await Promise.all(
      claimed.slice(i, i + SEND_CONCURRENCY).map(async (r) => {
        const row = byId.get(r.profileId);
        const s = stats.get(r.profileId);
        if (!row || !s) return skip(r.id, "Not a real active account");
        const channel: NudgeChannel = r.channel === "email" ? "email" : "push";

        if (r.templateKey === "custom" || r.templateKey.startsWith("custom:")) {
          const content = r.content as unknown as CustomNudgeContent | null;
          if (!content) return skip(r.id, "No content");
          if (channel === "push" && (!s.pushable || !s.remindersEnabled)) return skip(r.id, s.pushable ? "Reminders off" : "No push device");
          if (channel === "email" && (!s.emailable || !content.email)) return skip(r.id, "Unsubscribed or no email");
          const cap = capBlocker(s.history, channel, now);
          if (cap) return skip(r.id, cap);
          const text = customPlanContent(content, s);
          const url = content.url.startsWith("/") && !content.url.startsWith("//") ? content.url : "/feeds";
          const job: Job = {
            row,
            stats: s,
            plan: {
              ok: true,
              template: { ...NUDGE_TEMPLATES[0], key: "custom", url, email: undefined },
              variant: "a",
              channel,
              url,
              rendered: {
                ...text,
                email: content.email
                  ? { ...content.email, buttonUrl: safeUrl(url) ? url : "/feeds" }
                  : null,
              },
            },
          };
          await db.update(nudgeSends).set({ title: text.title, body: text.body, url }).where(eq(nudgeSends.id, r.id));
          if (await deliverToRow(db, r.id, job, now)) result.sent++;
          else result.failed++;
          return;
        }

        if (TEMPLATE_BY_KEY[r.templateKey]?.requested && (settings.disabledTemplates.includes(r.templateKey) || settings.paused[r.templateKey])) {
          return skip(r.id, "Switched off");
        }
        const plan = planNudge(s, {
          now,
          settings,
          arms,
          rng,
          channels: { push: channel === "push", email: channel === "email" },
          onlyTemplate: r.templateKey,
        });
        if (!plan.ok) return skip(r.id, plan.reason);
        await db
          .update(nudgeSends)
          .set({ variant: plan.variant, title: plan.rendered.title, body: plan.rendered.body, url: plan.url })
          .where(eq(nudgeSends.id, r.id));
        if (await deliverToRow(db, r.id, { row, stats: s, plan }, now)) result.sent++;
        else result.failed++;
      })
    );
  }
  return result;
}
