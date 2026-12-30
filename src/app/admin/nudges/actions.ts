"use server";

import { randomUUID } from "node:crypto";
import { and, eq, inArray, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { devicePushTokens, emailUnsubscribes, engagementPrefs, moderationActions, pushSubscriptions } from "@/server/db/schema";
import { nudgeSends } from "@/server/db/schema/nudges";
import { allowEmailAction } from "@/server/email-campaigns/rate-limit";
import { safeUrl } from "@/lib/email-campaigns/render";
import { describeSegment, isDeliverableEmail, normalizeSegment, resolveSegment } from "@/server/email-campaigns/segments";
import { istInfo, parseClock, renderNudge } from "@/lib/nudges/engine";
import { type AutopilotResult, type CustomNudgeContent, drainNudgeQueue, isMissingNudgeTable, runAutopilot } from "@/server/nudges/run";
import { deliverEmail, deliverPush } from "@/server/nudges/send";
import { getNudgeSettings, saveNudgeConfig, setAutopilot, setNewMemberAutopilot } from "@/server/nudges/settings";
import { ALL_NEEDS, loadCandidatesByIds, loadNudgeStats } from "@/server/nudges/stats";
import { fillVariables, SAMPLE_VARS, TEMPLATE_BY_KEY } from "@/lib/nudges/templates";
import { requireAdminProfile } from "@/app/admin/_lib/guard";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type Db = Awaited<ReturnType<typeof requireAdminProfile>>["db"];

/** Biggest audience one manual send may queue; split bigger ones by college. */
const MAX_MANUAL_RECIPIENTS = 5000;
const MIGRATION_HINT = "The nudge_sends table is missing. Apply drizzle/manual/0021_nudges.sql first.";

function fail(error: unknown, fallback: string): { ok: false; error: string } {
  if (isMissingNudgeTable(error)) return { ok: false, error: MIGRATION_HINT };
  console.error(`[admin/nudges] ${fallback}:`, error);
  return { ok: false, error: fallback };
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

async function audit(db: Db, moderatorId: string, action: string, targetId: string, reason: string) {
  try {
    await db.insert(moderationActions).values({ moderatorId, targetType: "USER", targetId, action, reason: reason.slice(0, 500) });
  } catch (error) {
    console.warn("[admin/nudges] audit log failed:", error);
  }
}

// ─── Settings ────────────────────────────────────────────────────────────

export async function setNudgeAutopilot(on: boolean): Promise<Result> {
  const { db, profile } = await requireAdminProfile();
  if (!(await allowEmailAction(`nudge-settings:${profile.id}`, 30, 60))) return { ok: false, error: "Slow down a little." };
  try {
    await setAutopilot(db, on === true);
    await audit(db, profile.id, on ? "NUDGES_AUTOPILOT_ON" : "NUDGES_AUTOPILOT_OFF", profile.id, `Autopilot turned ${on ? "on" : "off"}`);
    revalidatePath("/admin/nudges");
    return { ok: true };
  } catch (error) {
    return fail(error, "Could not change the autopilot");
  }
}

/** New-member autopilot: new-member templates to members 0 to 7 days old while the main autopilot is off. */
export async function setNudgeNewMemberAutopilot(on: boolean): Promise<Result> {
  const { db, profile } = await requireAdminProfile();
  if (!(await allowEmailAction(`nudge-settings:${profile.id}`, 30, 60))) return { ok: false, error: "Slow down a little." };
  try {
    await setNewMemberAutopilot(db, on === true);
    await audit(
      db,
      profile.id,
      on ? "NUDGES_NEW_MEMBER_AUTOPILOT_ON" : "NUDGES_NEW_MEMBER_AUTOPILOT_OFF",
      profile.id,
      `New-member autopilot turned ${on ? "on" : "off"}`
    );
    revalidatePath("/admin/nudges");
    return { ok: true };
  } catch (error) {
    return fail(error, "Could not change the new-member autopilot");
  }
}

export async function saveNudgeSettings(input: {
  pushDailyCap: number;
  emailDailyCap: number;
  quietStart: string;
  quietEnd: string;
  emailEnabled: boolean;
}): Promise<Result> {
  const { db, profile } = await requireAdminProfile();
  if (!(await allowEmailAction(`nudge-settings:${profile.id}`, 30, 60))) return { ok: false, error: "Slow down a little." };
  const quietStart = parseClock(input?.quietStart);
  const quietEnd = parseClock(input?.quietEnd);
  if (quietStart === null || quietEnd === null) return { ok: false, error: "Quiet hours must look like 22:30." };
  const push = Number(input?.pushDailyCap);
  const email = Number(input?.emailDailyCap);
  if (!Number.isInteger(push) || push < 0 || push > 100_000) return { ok: false, error: "Push cap must be 0 to 100,000." };
  if (!Number.isInteger(email) || email < 0 || email > 20_000) return { ok: false, error: "Email cap must be 0 to 20,000." };
  try {
    const current = await getNudgeSettings(db);
    await saveNudgeConfig(db, {
      ...current,
      pushDailyCap: push,
      emailDailyCap: email,
      quietStart,
      quietEnd,
      emailEnabled: input?.emailEnabled !== false,
    });
    revalidatePath("/admin/nudges");
    return { ok: true };
  } catch (error) {
    return fail(error, "Could not save settings");
  }
}

export async function setNudgeTemplateEnabled(key: string, enabled: boolean): Promise<Result> {
  const { db, profile } = await requireAdminProfile();
  if (!(await allowEmailAction(`nudge-settings:${profile.id}`, 60, 60))) return { ok: false, error: "Slow down a little." };
  if (!TEMPLATE_BY_KEY[key]) return { ok: false, error: "Unknown template." };
  try {
    const current = await getNudgeSettings(db);
    const disabled = new Set(current.disabledTemplates);
    if (enabled) disabled.delete(key);
    else disabled.add(key);
    await saveNudgeConfig(db, { ...current, disabledTemplates: [...disabled] });
    revalidatePath("/admin/nudges");
    return { ok: true };
  } catch (error) {
    return fail(error, "Could not change the template");
  }
}

/** Clears an auto-pause. The pruner then only judges sends made after now. */
export async function resumeNudgeTrigger(key: string): Promise<Result> {
  const { db, profile } = await requireAdminProfile();
  if (!(await allowEmailAction(`nudge-settings:${profile.id}`, 30, 60))) return { ok: false, error: "Slow down a little." };
  if (!TEMPLATE_BY_KEY[key]) return { ok: false, error: "Unknown template." };
  try {
    const current = await getNudgeSettings(db);
    const paused = { ...current.paused };
    delete paused[key];
    await saveNudgeConfig(db, { ...current, paused, resumed: { ...current.resumed, [key]: new Date().toISOString() } });
    await audit(db, profile.id, "NUDGES_RESUME_TRIGGER", profile.id, `Resumed ${key}`);
    revalidatePath("/admin/nudges");
    return { ok: true };
  } catch (error) {
    return fail(error, "Could not resume the trigger");
  }
}

/** What the autopilot would send right now. Writes and sends nothing. */
export async function previewAutopilotRun(): Promise<
  Result<{ result: Pick<AutopilotResult, "istTime" | "openTemplates" | "considered" | "plannedCount" | "skipped" | "caps"> & { sample: AutopilotResult["planned"] } }>
> {
  const { profile } = await requireAdminProfile();
  if (!(await allowEmailAction(`nudge-preview:${profile.id}`, 6, 60))) return { ok: false, error: "Wait a few seconds between previews." };
  try {
    const r = await runAutopilot({ dryRun: true });
    if (!r.ok) return { ok: false, error: r.error ?? "Preview failed" };
    return {
      ok: true,
      result: {
        istTime: r.istTime,
        openTemplates: r.openTemplates,
        considered: r.considered,
        plannedCount: r.plannedCount,
        skipped: r.skipped,
        caps: r.caps,
        // Counts only, no student ids, in the browser.
        sample: r.planned.slice(0, 12).map((p) => ({ ...p, profileId: "" })),
      },
    };
  } catch (error) {
    return fail(error, "Could not preview the next run");
  }
}

// ─── Manual send ─────────────────────────────────────────────────────────

export type ManualMessage = { kind: "template"; templateKey: string } | { kind: "custom"; content: CustomNudgeContent };
export interface ManualChannels {
  push: boolean;
  email: boolean;
}

function normalizeCustom(input: unknown): CustomNudgeContent | string {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const title = text(raw.title, 120).trim();
  const body = text(raw.body, 240).trim();
  const url = text(raw.url, 300).trim() || "/feeds";
  if (!title) return "Add a push title.";
  if (!body) return "Add a push message.";
  if (!url.startsWith("/") || url.startsWith("//")) return "The link must be a CampusLoop path like /events.";
  const vars = `${title} ${body}`.match(/\{\{\s*([a-z_]+)/gi) ?? [];
  for (const v of vars) {
    const name = v.replace(/[{\s]/g, "").toLowerCase();
    if (name !== "first_name" && name !== "college") return "Custom text can only use {{first_name}} and {{college}}.";
  }
  const e = (raw.email && typeof raw.email === "object" ? raw.email : null) as Record<string, unknown> | null;
  const email =
    e && text(e.subject, 200).trim()
      ? {
          subject: text(e.subject, 200).trim(),
          preheader: text(e.preheader, 200).trim(),
          heading: text(e.heading, 200).trim(),
          body: text(e.body, 8000),
          buttonLabel: text(e.buttonLabel, 60).trim() || "Open CampusLoop",
        }
      : null;
  return { title, body, url, email };
}

function normalizeMessage(input: unknown): ManualMessage | string {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  if (raw.kind === "template") {
    const key = text(raw.templateKey, 60);
    return TEMPLATE_BY_KEY[key] && !TEMPLATE_BY_KEY[key].requested ? { kind: "template", templateKey: key } : "Pick a template.";
  }
  const custom = normalizeCustom(raw.content);
  return typeof custom === "string" ? custom : { kind: "custom", content: custom };
}

interface Audience {
  push: string[];
  email: string[];
  total: number;
  summary: string;
}

async function resolveAudience(db: Db, segmentInput: unknown, channels: ManualChannels, message: ManualMessage): Promise<Audience> {
  const spec = normalizeSegment(segmentInput);
  const rows = await resolveSegment(db, spec, new Date(), { requireEmail: false });
  const ids = rows.map((r) => r.id);
  const pushable = new Set<string>();
  const unsub = new Set<string>();
  const remindersOff = new Set<string>();
  for (let i = 0; i < ids.length; i += 500) {
    const part = ids.slice(i, i + 500);
    const emails = rows.slice(i, i + 500).map((r) => r.email?.trim().toLowerCase()).filter((e): e is string => Boolean(e));
    const [web, app, unsubs, prefs] = await Promise.all([
      db.selectDistinct({ id: pushSubscriptions.userId }).from(pushSubscriptions).where(inArray(pushSubscriptions.userId, part)),
      db
        .selectDistinct({ id: devicePushTokens.profileId })
        .from(devicePushTokens)
        .where(inArray(devicePushTokens.profileId, part))
        .catch(() => [] as { id: string }[]),
      db
        .select({ id: emailUnsubscribes.profileId, email: emailUnsubscribes.email })
        .from(emailUnsubscribes)
        .where(emails.length > 0 ? or(inArray(emailUnsubscribes.profileId, part), inArray(emailUnsubscribes.email, emails)) : inArray(emailUnsubscribes.profileId, part)),
      db
        .select({ id: engagementPrefs.profileId })
        .from(engagementPrefs)
        .where(and(inArray(engagementPrefs.profileId, part), eq(engagementPrefs.remindersEnabled, false)))
        .catch(() => [] as { id: string }[]),
    ]);
    for (const r of web) pushable.add(r.id);
    for (const r of app) pushable.add(r.id);
    const unsubEmails = new Set(unsubs.map((u) => u.email));
    for (const r of rows.slice(i, i + 500)) {
      if (unsubs.some((u) => u.id === r.id) || unsubEmails.has(r.email?.trim().toLowerCase() ?? "")) unsub.add(r.id);
    }
    for (const r of prefs) remindersOff.add(r.id);
  }
  const hasEmail =
    message.kind === "template" ? Boolean(TEMPLATE_BY_KEY[message.templateKey]?.email) : Boolean(message.content.email);
  const push = channels.push ? rows.filter((r) => pushable.has(r.id) && !remindersOff.has(r.id)).map((r) => r.id) : [];
  const email =
    channels.email && hasEmail ? rows.filter((r) => isDeliverableEmail(r.email) && !unsub.has(r.id)).map((r) => r.id) : [];
  const collegeNames =
    spec.institutionIds.length > 0
      ? Object.fromEntries(
          (
            await db.query.institutions.findMany({
              columns: { id: true, name: true },
              where: (t, { inArray: within }) => within(t.id, spec.institutionIds),
            })
          ).map((x) => [x.id, x.name])
        )
      : {};
  return { push, email, total: rows.length, summary: describeSegment(spec, collegeNames) };
}

export async function countNudgeAudience(
  segment: unknown,
  channels: ManualChannels,
  messageInput: unknown
): Promise<Result<{ matched: number; push: number; email: number; summary: string; tooMany: boolean }>> {
  const { db, profile } = await requireAdminProfile();
  if (!(await allowEmailAction(`nudge-count:${profile.id}`, 90, 60))) return { ok: false, error: "Slow down a little." };
  const message = normalizeMessage(messageInput);
  const msg: ManualMessage = typeof message === "string" ? { kind: "template", templateKey: "inactive_7d" } : message;
  try {
    const a = await resolveAudience(db, segment, channels, msg);
    return {
      ok: true,
      matched: a.total,
      push: a.push.length,
      email: a.email.length,
      summary: a.summary,
      tooMany: a.push.length + a.email.length > MAX_MANUAL_RECIPIENTS,
    };
  } catch (error) {
    return fail(error, "Could not count this audience");
  }
}

/** Sends the nudge to the signed-in admin only, marked [Test]. */
export async function sendNudgeTestToMe(messageInput: unknown, channels: ManualChannels): Promise<Result<{ sent: string[] }>> {
  const { db, profile } = await requireAdminProfile();
  if (!(await allowEmailAction(`nudge-test:${profile.id}`, 10, 600))) return { ok: false, error: "Test limit reached (10 per 10 minutes)." };
  const message = normalizeMessage(messageInput);
  if (typeof message === "string") return { ok: false, error: message };
  const now = new Date();
  try {
    const [me] = await loadCandidatesByIds(db, [profile.id]);
    const stats = me ? (await loadNudgeStats(db, [me], { now, needs: ALL_NEEDS })).stats.get(profile.id) : undefined;
    // Real numbers when the admin has them; otherwise sample numbers (it's a test, marked as such).
    const vars = { ...SAMPLE_VARS, ...stats?.vars };
    for (const [k, v] of Object.entries(stats?.vars ?? {})) if (typeof v === "number" && v <= 0) (vars as Record<string, unknown>)[k] = (SAMPLE_VARS as Record<string, unknown>)[k];

    let title: string;
    let body: string;
    let url: string;
    let email: CustomNudgeContent["email"] = null;
    let key: string;
    if (message.kind === "template") {
      const t = TEMPLATE_BY_KEY[message.templateKey];
      const rendered = renderNudge(t, t.variants[0], vars);
      title = rendered.title;
      body = rendered.body;
      url = t.url;
      email = rendered.email;
      key = t.key;
    } else {
      title = fillVariables(message.content.title, vars);
      body = fillVariables(message.content.body, vars);
      url = message.content.url;
      email = message.content.email ?? null;
      key = "custom";
    }

    const sent: string[] = [];
    const ist = istInfo(now);
    if (channels.push) {
      const [row] = await db
        .insert(nudgeSends)
        .values({
          profileId: profile.id,
          templateKey: `test:${key}`,
          channel: "push",
          source: "test",
          status: "SENT",
          localDate: now.toISOString(),
          title: `[Test] ${title}`,
          body,
          url,
          sentAt: now,
          sendHour: ist.hour,
        })
        .returning({ id: nudgeSends.id });
      await deliverPush(db, { sendId: row.id, profileId: profile.id, templateKey: `test:${key}`, title: `[Test] ${title}`, body, url });
      sent.push("push");
    }
    if (channels.email && email) {
      if (!isDeliverableEmail(profile.email)) return { ok: false, error: "Your admin account has no deliverable email." };
      const res = await deliverEmail({
        sendId: "test",
        profileId: profile.id,
        email: profile.email as string,
        content: { ...email, buttonUrl: safeUrl(url) ? url : "/feeds" },
        vars: { first_name: vars.first_name ?? null, college: vars.college ?? null, username: profile.username },
        test: true,
      });
      if (!res.ok) return { ok: false, error: res.error ?? "Email failed" };
      sent.push("email");
    }
    if (sent.length === 0) return { ok: false, error: "Pick a channel (email needs a template or custom text with an email)." };
    return { ok: true, sent };
  } catch (error) {
    return fail(error, "Could not send the test");
  }
}

export async function sendManualNudge(input: {
  segment: unknown;
  message: unknown;
  channels: ManualChannels;
  expectedCount: number;
}): Promise<Result<{ queued: number; sentNow: number; skippedNow: number }>> {
  const { db, profile } = await requireAdminProfile();
  if (!(await allowEmailAction(`nudge-send:${profile.id}`, 5, 3600))) return { ok: false, error: "Send limit reached (5 per hour)." };
  const message = normalizeMessage(input?.message);
  if (typeof message === "string") return { ok: false, error: message };
  const channels: ManualChannels = { push: input?.channels?.push === true, email: input?.channels?.email === true };
  if (!channels.push && !channels.email) return { ok: false, error: "Pick at least one channel." };

  try {
    const audience = await resolveAudience(db, input?.segment, channels, message);
    const total = audience.push.length + audience.email.length;
    if (total === 0) return { ok: false, error: "Nobody in this audience can get this nudge." };
    if (total > MAX_MANUAL_RECIPIENTS) {
      return { ok: false, error: `Over ${MAX_MANUAL_RECIPIENTS.toLocaleString("en-IN")} sends. Narrow the audience.` };
    }
    if (Number(input?.expectedCount) !== total) {
      return { ok: false, error: `The audience changed to ${total.toLocaleString("en-IN")}. Check and confirm again.` };
    }

    const batchId = randomUUID();
    const now = new Date();
    const localDate = istInfo(now).date;
    const templateKey = message.kind === "template" ? message.templateKey : "custom";
    const content = message.kind === "custom" ? (message.content as unknown as Record<string, unknown>) : null;
    const rows = [
      ...audience.push.map((id) => ({ id, channel: "push" })),
      ...audience.email.map((id) => ({ id, channel: "email" })),
    ];
    let queued = 0;
    for (let i = 0; i < rows.length; i += 500) {
      const inserted = await db
        .insert(nudgeSends)
        .values(
          rows.slice(i, i + 500).map((r) => ({
            profileId: r.id,
            // Custom sends get their own key per batch, so two custom sends on one day both go out.
            templateKey: templateKey === "custom" ? `custom:${batchId.slice(0, 8)}` : templateKey,
            channel: r.channel,
            source: "manual",
            batchId,
            status: "QUEUED",
            localDate,
            content,
          }))
        )
        .onConflictDoNothing()
        .returning({ id: nudgeSends.id });
      queued += inserted.length;
    }
    await audit(
      db,
      profile.id,
      "NUDGE_SEND",
      batchId,
      `${templateKey} to ${queued} (${audience.push.length} push, ${audience.email.length} email). ${audience.summary}`
    );

    // First batch right away; the cron sends the rest.
    const drained = await drainNudgeQueue({ maxRows: 150, budgetMs: 15_000 });
    revalidatePath("/admin/nudges");
    return { ok: true, queued, sentNow: drained.sent, skippedNow: drained.skipped };
  } catch (error) {
    return fail(error, "Could not queue the nudge");
  }
}

export async function drainNudgesNow(): Promise<Result<{ sent: number; skipped: number; failed: number; deferred?: string }>> {
  const { profile } = await requireAdminProfile();
  if (!(await allowEmailAction(`nudge-drain:${profile.id}`, 6, 60))) return { ok: false, error: "Wait a few seconds between batches." };
  try {
    const r = await drainNudgeQueue({ maxRows: 200, budgetMs: 20_000 });
    revalidatePath("/admin/nudges");
    return { ok: true, sent: r.sent, skipped: r.skipped, failed: r.failed, deferred: r.deferred };
  } catch (error) {
    return fail(error, "Could not send a batch");
  }
}
