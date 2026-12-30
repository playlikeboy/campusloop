/**
 * Activity log for the private "Campusloop Logs" Telegram group.
 *
 * `logAdminEvent(event)` is fire-and-forget: it returns at once, the lookups
 * and the send run under ctx.waitUntil (runInBackground), and nothing throws.
 * Real people only: seeded profiles and the public demo account are skipped,
 * and nothing is sent outside production unless TELEGRAM_LOG_DEV=1.
 *
 * Rate safety: Telegram allows about 20 messages a minute per group. We send
 * at most ADMIN_LOG_PER_MINUTE (18) per clock minute, counted in Redis across
 * Workers (per isolate without Redis). Extra events are dropped, counted per
 * day, and the daily digest reports how many were skipped.
 */

import { and, count, eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { institutions, userProfiles } from "@/server/db/schema";
import { runInBackground } from "@/server/platform/background";
import { DEMO_CREDENTIALS } from "@/lib/account/demo-credentials";
import { getRedis } from "@/server/platform/redis";
import {
  type AdminEventType,
  emailDomain,
  formatAdminEvent,
  type LogPerson,
  type ResolvedAdminEvent,
} from "./admin-log-format";
import { createTelegramApi } from "./api";

export const ADMIN_LOG_PER_MINUTE = 18;

export type AdminEvent =
  | { type: "signup" | "onboarded"; profileId: string; source?: string | null }
  | { type: "verified"; profileId: string; method: string }
  | { type: "invite"; inviterId: string; invitedId: string }
  | { type: "post"; profileId: string; postId: string; preview: string; anonymous?: boolean; heldFor?: string | null }
  | { type: "confession"; profileId: string; postId: string; preview: string; institutionId?: string | null }
  | { type: "crush_match"; profileId: string; institutionId?: string | null }
  | { type: "ask"; recipientId: string }
  | { type: "report"; reporterId: string; reason: string; targetType: string }
  | { type: "event"; profileId: string; eventId: string; title: string; institutionId?: string | null }
  | { type: "upload"; profileId: string; resourceId: string; title: string; institutionId?: string | null }
  | { type: "tg_link"; profileId: string; telegramUsername?: string | null };

/** The profile that decides whether this event is from a real person. */
function actorId(e: AdminEvent): string {
  switch (e.type) {
    case "invite":
      return e.invitedId;
    case "ask":
      return e.recipientId;
    case "report":
      return e.reporterId;
    default:
      return e.profileId;
  }
}

export function adminLogEnabled(env: Record<string, string | undefined> = process.env): boolean {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_ADMIN_CHAT_ID) return false;
  return env.NODE_ENV === "production" || env.TELEGRAM_LOG_DEV === "1";
}

interface ActorRow {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  isSeeded: boolean;
  isCollegeVerified: boolean;
  institutionId: string | null;
}

export function isRealActor(row: Pick<ActorRow, "isSeeded" | "email" | "username"> | null | undefined): boolean {
  if (!row || row.isSeeded) return false;
  if (row.email?.toLowerCase() === DEMO_CREDENTIALS.email) return false;
  if (row.username === DEMO_CREDENTIALS.username) return false;
  return true;
}

async function loadProfile(id: string): Promise<ActorRow | null> {
  const row = await getDb().query.userProfiles.findFirst({
    where: eq(userProfiles.id, id),
    columns: {
      id: true,
      username: true,
      displayName: true,
      email: true,
      isSeeded: true,
      isCollegeVerified: true,
      institutionId: true,
    },
  });
  return (row as ActorRow | undefined) ?? null;
}

async function collegeName(id: string | null | undefined): Promise<string | null> {
  if (!id) return null;
  const row = await getDb().query.institutions.findFirst({ where: eq(institutions.id, id), columns: { name: true } });
  return row?.name ?? null;
}

async function toPerson(row: ActorRow): Promise<LogPerson> {
  return {
    displayName: row.displayName,
    username: row.username,
    college: await collegeName(row.institutionId),
    verified: row.isCollegeVerified,
    emailDomain: emailDomain(row.email),
  };
}

/** total / today / week for a table with created_at, real rows only where the table knows. */
async function tally(table: string, where = "true"): Promise<{ total: number; today: number; week: number }> {
  const res = await getDb().execute(
    sql.raw(`select count(*)::int as total,
      count(*) filter (where created_at >= now() - interval '1 day')::int as today,
      count(*) filter (where created_at >= now() - interval '7 days')::int as week
      from ${table} where ${where}`)
  );
  const row = (res as unknown as { rows: Array<{ total: number; today: number; week: number }> }).rows[0];
  return { total: Number(row?.total ?? 0), today: Number(row?.today ?? 0), week: Number(row?.week ?? 0) };
}

const TALLY: Partial<Record<AdminEventType, [string, string?]>> = {
  signup: ["user_profiles", "is_seeded = false"],
  onboarded: ["user_profiles", "is_seeded = false and onboarding_completed = true"],
  verified: ["user_profiles", "is_seeded = false and is_college_verified = true"],
  post: ["posts", "is_seeded = false and type <> 'CONFESSION'"],
  confession: ["posts", "is_seeded = false and type = 'CONFESSION'"],
  report: ["reports"],
  event: ["events"],
  upload: ["academic_resources"],
  ask: ["ask_messages"],
};

async function resolve(e: AdminEvent): Promise<ResolvedAdminEvent | null> {
  const actor = await loadProfile(actorId(e));
  if (!isRealActor(actor) || !actor) return null;

  const spec = TALLY[e.type];
  const counts = spec ? await tally(spec[0], spec[1]).catch(() => null) : null;
  const base: ResolvedAdminEvent = {
    type: e.type,
    total: counts?.total ?? 0,
    today: counts?.today,
    week: counts?.week,
  };

  switch (e.type) {
    case "signup":
    case "onboarded":
      return { ...base, person: await toPerson(actor), source: e.source ?? null };
    case "verified":
      return { ...base, person: await toPerson(actor), method: e.method };
    case "invite": {
      const inviter = await loadProfile(e.inviterId);
      const [{ value }] = await getDb()
        .select({ value: count() })
        .from(userProfiles)
        .where(and(eq(userProfiles.isSeeded, false), sql`${userProfiles.referredById} is not null`));
      return {
        ...base,
        total: Number(value),
        person: inviter ? await toPerson(inviter) : null,
        other: await toPerson(actor),
      };
    }
    case "post":
      return {
        ...base,
        // Anonymous posts never show who wrote them.
        person: e.anonymous ? null : await toPerson(actor),
        anonymous: Boolean(e.anonymous),
        heldFor: e.heldFor ?? null,
        preview: e.preview,
        link: `https://campusloop.space/post/${e.postId}`,
      };
    case "confession":
      return { ...base, preview: e.preview, college: await collegeName(e.institutionId ?? actor.institutionId) };
    case "crush_match":
      return { ...base, total: await bumpCounter("crush_match"), college: await collegeName(e.institutionId ?? actor.institutionId) };
    case "ask":
      return base;
    case "report":
      return { ...base, reason: e.reason, targetType: e.targetType };
    case "event":
      return {
        ...base,
        title: e.title,
        person: await toPerson(actor),
        college: await collegeName(e.institutionId ?? null),
        link: `https://campusloop.space/events/${e.eventId}`,
      };
    case "upload":
      return { ...base, title: e.title, person: await toPerson(actor), college: await collegeName(e.institutionId ?? null) };
    case "tg_link":
      return { ...base, total: await bumpCounter("tg_link"), person: await toPerson(actor), telegramUsername: e.telegramUsername };
  }
}

/** A running counter in Redis for events without their own table. 0 without Redis. */
async function bumpCounter(name: string): Promise<number> {
  try {
    return (await getRedis()?.incr(`tg:adminlog:count:${name}`)) ?? 0;
  } catch {
    return 0;
  }
}

const memoryMinute = { minute: "", sent: 0 };

/** true when this message may go out now; false when the minute's budget is spent. */
export async function takeSendSlot(now = new Date()): Promise<boolean> {
  const minute = now.toISOString().slice(0, 16);
  const redis = getRedis();
  if (redis) {
    try {
      const key = `tg:adminlog:min:${minute}`;
      const [n] = await redis.pipeline().incr(key).expire(key, 120).exec<[number, number]>();
      if (Number(n) <= ADMIN_LOG_PER_MINUTE) return true;
      const dropKey = `tg:adminlog:dropped:${now.toISOString().slice(0, 10)}`;
      await redis.pipeline().incr(dropKey).expire(dropKey, 3 * 86400).exec();
      return false;
    } catch {
      // Fall through to memory.
    }
  }
  if (memoryMinute.minute !== minute) {
    memoryMinute.minute = minute;
    memoryMinute.sent = 0;
  }
  memoryMinute.sent += 1;
  return memoryMinute.sent <= ADMIN_LOG_PER_MINUTE;
}

export async function droppedLogsOn(date: string): Promise<number> {
  try {
    return Number((await getRedis()?.get<number>(`tg:adminlog:dropped:${date}`)) ?? 0);
  } catch {
    return 0;
  }
}

/** Sends one HTML message to the admin logs group. Never throws. */
export async function sendAdminLog(html: string, options: { bypassRateLimit?: boolean } = {}): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = Number(process.env.TELEGRAM_ADMIN_CHAT_ID);
  if (!token || !Number.isFinite(chatId) || chatId === 0) return false;
  if (!options.bypassRateLimit && !(await takeSendSlot())) return false;
  const sent = await createTelegramApi(token).sendMessage(chatId, { text: html });
  return Boolean(sent);
}

async function processEvent(event: AdminEvent): Promise<void> {
  const resolved = await resolve(event);
  if (!resolved) return;
  await sendAdminLog(formatAdminEvent(resolved));
}

/** Fire-and-forget. Safe to call from any server path after the action succeeded. */
export function logAdminEvent(event: AdminEvent): void {
  try {
    if (!adminLogEnabled()) return;
    runInBackground(processEvent(event), `admin log ${event.type}`);
  } catch {
    // Never affect the caller.
  }
}
