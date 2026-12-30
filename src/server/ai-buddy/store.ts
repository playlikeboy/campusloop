import "server-only";

import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { aiBuddyActions, aiBuddyModelCalls, aiBuddyUsageDaily, platformSettings, type UserProfile, userProfiles } from "@/server/db/schema";
import { AI_PERSONA_USERNAMES, type BuddyActionKind } from "@/lib/ai-buddy/config";
import type { PersonaId } from "./personas";
import type { Attempt } from "./model";
import type { ModelUsage } from "./providers";
import {
  AI_BUDDY_SETTING_KEY,
  type BuddySettings,
  dailyBudgetUsd,
  istDayKey,
  isOverBudget,
  parseBuddySettings,
} from "./settings";

/* ── Settings (60 s per-isolate cache, like the other admin switches) ─────── */

const SETTINGS_TTL_MS = 60_000;
const g = globalThis as typeof globalThis & {
  campusloopAiBuddySettings?: { value: BuddySettings; expires: number };
  campusloopAiProfiles?: { value: Map<string, UserProfile>; expires: number };
};

export async function getBuddySettings({ fresh = false }: { fresh?: boolean } = {}): Promise<BuddySettings> {
  const hit = g.campusloopAiBuddySettings;
  if (!fresh && hit && hit.expires > Date.now()) return hit.value;
  let value: BuddySettings;
  try {
    const row = await getDb().query.platformSettings.findFirst({
      where: eq(platformSettings.key, AI_BUDDY_SETTING_KEY),
    });
    value = parseBuddySettings(row?.value);
  } catch (error) {
    console.error("[ai-buddy] failed to read settings:", error);
    value = hit?.value ?? parseBuddySettings(null);
  }
  g.campusloopAiBuddySettings = { value, expires: Date.now() + SETTINGS_TTL_MS };
  return value;
}

export async function saveBuddySettings(next: BuddySettings): Promise<BuddySettings> {
  const value = parseBuddySettings(JSON.stringify(next));
  const json = JSON.stringify(value);
  await getDb()
    .insert(platformSettings)
    .values({ key: AI_BUDDY_SETTING_KEY, value: json, updatedAt: new Date() })
    .onConflictDoUpdate({ target: platformSettings.key, set: { value: json, updatedAt: new Date() } });
  g.campusloopAiBuddySettings = { value, expires: Date.now() + SETTINGS_TTL_MS };
  return value;
}

export function clearBuddyCaches() {
  g.campusloopAiBuddySettings = undefined;
  g.campusloopAiProfiles = undefined;
}

/* ── The AI accounts ─────────────────────────────────────────────────────── */

/** All AI persona profiles by username. Empty until scripts/ai-buddy/create-accounts.ts has run. Cached 5 min. */
export async function getAiProfiles(): Promise<Map<string, UserProfile>> {
  const hit = g.campusloopAiProfiles;
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = new Map<string, UserProfile>();
  try {
    const rows = await getDb().query.userProfiles.findMany({
      where: and(eq(userProfiles.isAi, true), inArray(userProfiles.username, [...AI_PERSONA_USERNAMES])),
    });
    for (const r of rows) value.set(r.username, r);
  } catch (error) {
    console.error("[ai-buddy] failed to load AI profiles:", error);
  }
  g.campusloopAiProfiles = { value, expires: Date.now() + (value.size ? 300_000 : 60_000) };
  return value;
}

export async function getPersonaProfile(id: PersonaId): Promise<UserProfile | null> {
  return (await getAiProfiles()).get(id) ?? null;
}

/** Loopy's profile, or null until the accounts script has run. */
export async function getBuddyProfile(): Promise<UserProfile | null> {
  return getPersonaProfile("loopy");
}

/* ── Usage and the daily budget ──────────────────────────────────────────── */

export async function getUsageForDay(day = istDayKey()) {
  const row = await getDb().query.aiBuddyUsageDaily.findFirst({ where: eq(aiBuddyUsageDaily.day, day) });
  return (
    row ?? {
      day,
      calls: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      costUsd: 0,
      updatedAt: new Date(0),
    }
  );
}

export async function budgetState(day = istDayKey()) {
  const usage = await getUsageForDay(day);
  const budget = dailyBudgetUsd();
  return { usage, budget, spent: usage.costUsd, exceeded: isOverBudget(usage.costUsd, budget) };
}

export async function recordUsage(usage: ModelUsage, cost: number, day = istDayKey()): Promise<void> {
  await getDb()
    .insert(aiBuddyUsageDaily)
    .values({
      day,
      calls: 1,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      cacheReadTokens: usage.cacheReadTokens,
      cacheWriteTokens: usage.cacheWriteTokens,
      costUsd: cost,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: aiBuddyUsageDaily.day,
      set: {
        calls: sql`${aiBuddyUsageDaily.calls} + 1`,
        inputTokens: sql`${aiBuddyUsageDaily.inputTokens} + ${usage.inputTokens}`,
        outputTokens: sql`${aiBuddyUsageDaily.outputTokens} + ${usage.outputTokens}`,
        cacheReadTokens: sql`${aiBuddyUsageDaily.cacheReadTokens} + ${usage.cacheReadTokens}`,
        cacheWriteTokens: sql`${aiBuddyUsageDaily.cacheWriteTokens} + ${usage.cacheWriteTokens}`,
        costUsd: sql`${aiBuddyUsageDaily.costUsd} + ${cost}`,
        updatedAt: new Date(),
      },
    });
}

/* ── Action log ──────────────────────────────────────────────────────────── */

export type ActionInput = {
  kind: BuddyActionKind;
  status?: "DONE" | "SKIPPED" | "FAILED";
  targetUserId?: string | null;
  refId?: string | null;
  refUrl?: string | null;
  inputPreview?: string | null;
  outputPreview?: string | null;
  detail?: string | null;
  usage?: ModelUsage | null;
  costUsd?: number;
  provider?: string | null;
  model?: string | null;
  persona?: string | null;
  threadId?: string | null;
  chainId?: string | null;
  depth?: number;
  aiToAi?: boolean;
};

const clip = (s: string | null | undefined, n = 280) => (s ? (s.length > n ? `${s.slice(0, n - 1)}…` : s) : null);

/** Returns false when a unique index rejected it (already welcomed / already commented). */
export async function logAction(input: ActionInput): Promise<boolean> {
  try {
    await getDb()
      .insert(aiBuddyActions)
      .values({
        kind: input.kind,
        status: input.status ?? "DONE",
        targetUserId: input.targetUserId ?? null,
        refId: input.refId ?? null,
        refUrl: input.refUrl ?? null,
        inputPreview: clip(input.inputPreview),
        outputPreview: clip(input.outputPreview, 600),
        detail: clip(input.detail),
        inputTokens: (input.usage?.inputTokens ?? 0) + (input.usage?.cacheReadTokens ?? 0) + (input.usage?.cacheWriteTokens ?? 0),
        outputTokens: input.usage?.outputTokens ?? 0,
        costUsd: input.costUsd ?? 0,
        provider: input.provider ?? null,
        model: input.model ?? null,
        persona: input.persona ?? null,
        threadId: input.threadId ?? null,
        chainId: input.chainId ?? null,
        depth: input.depth ?? 0,
        aiToAi: input.aiToAi ?? false,
      });
    return true;
  } catch (error) {
    const msg = String((error as { message?: string })?.message ?? error);
    if (/duplicate key|unique/i.test(msg)) return false;
    console.error("[ai-buddy] failed to log action:", error);
    return false;
  }
}

export async function countActions({
  kind,
  since,
  targetUserId,
  status = "DONE",
}: {
  kind: BuddyActionKind;
  since: Date;
  targetUserId?: string;
  status?: "DONE" | "SKIPPED" | "FAILED";
}): Promise<number> {
  const conditions = [eq(aiBuddyActions.kind, kind), gte(aiBuddyActions.createdAt, since), eq(aiBuddyActions.status, status)];
  if (targetUserId) conditions.push(eq(aiBuddyActions.targetUserId, targetUserId));
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(aiBuddyActions)
    .where(and(...conditions));
  return row?.n ?? 0;
}

export async function hasAction({ kind, targetUserId, refId }: { kind: BuddyActionKind; targetUserId?: string; refId?: string }) {
  const conditions = [eq(aiBuddyActions.kind, kind), eq(aiBuddyActions.status, "DONE")];
  if (targetUserId) conditions.push(eq(aiBuddyActions.targetUserId, targetUserId));
  if (refId) conditions.push(eq(aiBuddyActions.refId, refId));
  const row = await getDb().query.aiBuddyActions.findFirst({ where: and(...conditions), columns: { id: true } });
  return Boolean(row);
}

/* ── Model call log (success rate and latency per provider/model) ───────── */

export async function recordModelCall(a: Attempt): Promise<void> {
  try {
    await getDb()
      .insert(aiBuddyModelCalls)
      .values({
        provider: a.provider,
        model: a.model.slice(0, 120),
        ok: a.ok,
        reason: a.reason?.slice(0, 200) ?? null,
        latencyMs: a.latencyMs,
        costUsd: a.costUsd,
      });
  } catch (error) {
    console.warn("[ai-buddy] failed to record model call:", error);
  }
}

export type ModelStat = { provider: string; model: string; calls: number; ok: number; avgMs: number; p50Ms: number };

export async function modelStats(since: Date): Promise<ModelStat[]> {
  const rows = await getDb()
    .select({
      provider: aiBuddyModelCalls.provider,
      model: aiBuddyModelCalls.model,
      calls: sql<number>`count(*)::int`,
      ok: sql<number>`count(*) filter (where ${aiBuddyModelCalls.ok})::int`,
      avgMs: sql<number>`coalesce(avg(${aiBuddyModelCalls.latencyMs}) filter (where ${aiBuddyModelCalls.ok}), 0)::int`,
      p50Ms: sql<number>`coalesce(percentile_cont(0.5) within group (order by ${aiBuddyModelCalls.latencyMs}), 0)::int`,
    })
    .from(aiBuddyModelCalls)
    .where(gte(aiBuddyModelCalls.createdAt, since))
    .groupBy(aiBuddyModelCalls.provider, aiBuddyModelCalls.model)
    .orderBy(sql`count(*) desc`);
  return rows;
}

/* ── Circuit breaker ─────────────────────────────────────────────────────── */

export async function tripBreaker(reason: string): Promise<void> {
  const current = await getBuddySettings({ fresh: true });
  if (current.breaker.tripped) return;
  await saveBuddySettings({ ...current, breaker: { tripped: true, reason, at: new Date().toISOString() } });
  await logAction({ kind: "BREAKER", status: "DONE", detail: `tripped: ${reason}` });
}

export async function resumeBreaker(byProfileId: string): Promise<void> {
  const current = await getBuddySettings({ fresh: true });
  await saveBuddySettings({ ...current, breaker: { tripped: false, reason: null, at: null } });
  await logAction({ kind: "BREAKER", status: "DONE", detail: `resumed by admin ${byProfileId}` });
}

/** Any logged action (DONE, SKIPPED or FAILED) for this kind and ref. Used so a slot is tried once. */
export async function hasAnyAction({ kind, refId }: { kind: BuddyActionKind; refId: string }) {
  const row = await getDb().query.aiBuddyActions.findFirst({
    where: and(eq(aiBuddyActions.kind, kind), eq(aiBuddyActions.refId, refId)),
    columns: { id: true },
  });
  return Boolean(row);
}

/* ── Admin page reads ────────────────────────────────────────────────────── */

export async function recentActions(limit = 60) {
  return getDb()
    .select({
      id: aiBuddyActions.id,
      kind: aiBuddyActions.kind,
      status: aiBuddyActions.status,
      persona: aiBuddyActions.persona,
      refUrl: aiBuddyActions.refUrl,
      inputPreview: aiBuddyActions.inputPreview,
      outputPreview: aiBuddyActions.outputPreview,
      detail: aiBuddyActions.detail,
      provider: aiBuddyActions.provider,
      model: aiBuddyActions.model,
      costUsd: aiBuddyActions.costUsd,
      chainId: aiBuddyActions.chainId,
      depth: aiBuddyActions.depth,
      aiToAi: aiBuddyActions.aiToAi,
      createdAt: aiBuddyActions.createdAt,
      targetUsername: userProfiles.username,
    })
    .from(aiBuddyActions)
    .leftJoin(userProfiles, eq(userProfiles.id, aiBuddyActions.targetUserId))
    .orderBy(sql`${aiBuddyActions.createdAt} desc`)
    .limit(limit);
}

export async function personaCountsSince(since: Date) {
  return getDb()
    .select({
      persona: aiBuddyActions.persona,
      kind: aiBuddyActions.kind,
      aiToAi: aiBuddyActions.aiToAi,
      n: sql<number>`count(*)::int`,
    })
    .from(aiBuddyActions)
    .where(and(gte(aiBuddyActions.createdAt, since), eq(aiBuddyActions.status, "DONE")))
    .groupBy(aiBuddyActions.persona, aiBuddyActions.kind, aiBuddyActions.aiToAi);
}

/** AI actions that belong to a chain with at least one AI-to-AI step, newest chains first. */
export async function aiToAiChains(since: Date) {
  return getDb()
    .select({
      id: aiBuddyActions.id,
      chainId: aiBuddyActions.chainId,
      persona: aiBuddyActions.persona,
      kind: aiBuddyActions.kind,
      depth: aiBuddyActions.depth,
      aiToAi: aiBuddyActions.aiToAi,
      refUrl: aiBuddyActions.refUrl,
      outputPreview: aiBuddyActions.outputPreview,
      createdAt: aiBuddyActions.createdAt,
    })
    .from(aiBuddyActions)
    .where(
      and(
        gte(aiBuddyActions.createdAt, since),
        eq(aiBuddyActions.status, "DONE"),
        sql`${aiBuddyActions.chainId} in (select chain_id from ai_buddy_actions where ai_to_ai and created_at >= ${since})`
      )
    )
    .orderBy(aiBuddyActions.chainId, aiBuddyActions.depth, aiBuddyActions.createdAt)
    .limit(200);
}

export async function usageHistory(days = 7) {
  return getDb()
    .select()
    .from(aiBuddyUsageDaily)
    .orderBy(sql`${aiBuddyUsageDaily.day} desc`)
    .limit(days);
}
