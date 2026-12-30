/**
 * Admin switches for the AI personas, stored as one JSON row in
 * `platform_settings` (key "ai_buddy"). Pure parsing lives here; reading and
 * saving is in store.ts.
 */
import { type ChainStep, defaultChain, normalizeChain } from "@/lib/ai-buddy/chain";
import { DEFAULT_DAILY_BUDGET_USD } from "@/lib/ai-buddy/config";
import { PERSONAS, type PersonaId } from "./personas";

export const AI_BUDDY_SETTING_KEY = "ai_buddy";

export type BuddySettings = {
  /** Master switch ("pause all AI"): when true no persona does anything at all. */
  paused: boolean;
  welcome: boolean;
  firstPosts: boolean;
  chat: boolean;
  telegram: boolean;
  /** Persona original posts (Byte, Scout, Chai, Dot). */
  personaPosts: boolean;
  /** Personas replying in their threads (to humans, and to each other within the limits). */
  threadReplies: boolean;
  /** Per-persona switch. */
  personas: Record<PersonaId, boolean>;
  /** AI-to-AI circuit breaker. Set automatically, cleared only by an admin. */
  breaker: { tripped: boolean; reason: string | null; at: string | null };
  /** Models tried in this order, with per-step switch and timeout. Steps without a key are skipped. */
  chain: ChainStep[];
};

export type BuddyBehaviour = "welcome" | "firstPosts" | "chat" | "telegram" | "personaPosts" | "threadReplies";

export const BEHAVIOURS: { key: BuddyBehaviour; label: string; note: string }[] = [
  { key: "welcome", label: "Welcome DM", note: "One friendly DM after a member finishes onboarding. Never twice." },
  {
    key: "firstPosts",
    label: "Comments on first posts",
    note: "If a member's first 3 posts get no comment in 20-40 min, Loopy leaves one. Max 20 a day.",
  },
  { key: "chat", label: "Chat replies", note: "Members can DM Loopy. 40 replies per member a day." },
  {
    key: "telegram",
    label: "Telegram replies",
    note: "Answers in the Telegram group when mentioned, or unanswered questions in Study Help and Feedback. Humans only.",
  },
  {
    key: "personaPosts",
    label: "Persona posts",
    note: "Byte, Scout, Chai and Dot post 1-3 times a day between 10:00 and 22:00 IST. Scout and Dot use real listings only.",
  },
  {
    key: "threadReplies",
    label: "Thread replies",
    note: "Personas answer people in their threads, and each other within strict limits (depth 2, 3 AI comments, 30 a day).",
  },
];

function defaultPersonas(): Record<PersonaId, boolean> {
  return Object.fromEntries(PERSONAS.map((p) => [p.id, p.enabledByDefault])) as Record<PersonaId, boolean>;
}

export function defaultBuddySettings(): BuddySettings {
  return {
    paused: false,
    welcome: true,
    firstPosts: true,
    chat: true,
    telegram: true,
    personaPosts: true,
    threadReplies: true,
    personas: defaultPersonas(),
    breaker: { tripped: false, reason: null, at: null },
    chain: defaultChain(),
  };
}

export function parseBuddySettings(raw: string | null | undefined): BuddySettings {
  const base = defaultBuddySettings();
  if (!raw) return base;
  try {
    const v = JSON.parse(raw) as Partial<Record<keyof BuddySettings, unknown>>;
    const bool = (x: unknown, d: boolean) => (typeof x === "boolean" ? x : d);
    const savedPersonas = (v.personas && typeof v.personas === "object" ? v.personas : {}) as Record<string, unknown>;
    const personas = Object.fromEntries(
      PERSONAS.map((p) => [p.id, bool(savedPersonas[p.id], base.personas[p.id])])
    ) as Record<PersonaId, boolean>;
    const b = (v.breaker && typeof v.breaker === "object" ? v.breaker : {}) as Record<string, unknown>;
    return {
      paused: typeof v.paused === "boolean" ? v.paused : base.paused,
      welcome: typeof v.welcome === "boolean" ? v.welcome : base.welcome,
      firstPosts: typeof v.firstPosts === "boolean" ? v.firstPosts : base.firstPosts,
      chat: typeof v.chat === "boolean" ? v.chat : base.chat,
      telegram: typeof v.telegram === "boolean" ? v.telegram : base.telegram,
      personaPosts: bool(v.personaPosts, base.personaPosts),
      threadReplies: bool(v.threadReplies, base.threadReplies),
      personas,
      breaker: {
        tripped: b.tripped === true,
        reason: typeof b.reason === "string" ? b.reason : null,
        at: typeof b.at === "string" ? b.at : null,
      },
      chain: normalizeChain(v.chain),
    };
  } catch {
    return base;
  }
}

export function isBehaviourOn(settings: BuddySettings, behaviour: BuddyBehaviour): boolean {
  return !settings.paused && settings[behaviour];
}

export function isPersonaOn(settings: BuddySettings, persona: PersonaId): boolean {
  return !settings.paused && settings.personas[persona] !== false;
}

/** AI_BUDDY_DAILY_USD, default $2. Bad values fall back to the default; 0 means "spend nothing". */
export function dailyBudgetUsd(env: string | undefined = process.env.AI_BUDDY_DAILY_USD): number {
  if (env === undefined || env.trim() === "") return DEFAULT_DAILY_BUDGET_USD;
  const n = Number(env);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_DAILY_BUDGET_USD;
}

export function isOverBudget(spentUsd: number, budgetUsd: number): boolean {
  return spentUsd >= budgetUsd;
}

/** IST calendar day, "YYYY-MM-DD". The budget resets at IST midnight. */
export function istDayKey(at: Date | number = Date.now()): string {
  const ms = (typeof at === "number" ? at : at.getTime()) + 5.5 * 60 * 60 * 1000;
  return new Date(ms).toISOString().slice(0, 10);
}

/** Start of the IST day containing `at`, as a Date. */
export function istDayStart(at: Date | number = Date.now()): Date {
  return new Date(`${istDayKey(at)}T00:00:00+05:30`);
}
