/**
 * The nudge engine: pure functions that decide who gets which nudge, on which
 * channel, with which copy variant, and when. No database imports: the cron
 * (./run.ts) loads real stats and history, this file decides, ./send.ts sends.
 *
 * Guardrails (all enforced here, all unit-tested):
 * - Real users only is enforced by the loader (not seeded, not demo, ACTIVE).
 * - Push only with reminders on; email only when not unsubscribed.
 * - Per student: 1 push nudge a day and 3 a week, 1 nudge email a week.
 *   Engagement-cron reminders count towards the push caps.
 * - "Missed you" templates never within 20h of the student's last visit.
 * - Quiet hours (default 22:30 to 08:30 IST). Streak-at-risk goes out only
 *   19:00 to 22:00 IST.
 * - The same template is not repeated to a student within 14 days.
 * - After the 30-day "we'll stop" nudge, nothing more until they come back.
 * - Every number in the copy is a real count; a variant that uses a count that
 *   is 0 or missing is ineligible.
 *
 * Self-optimisation:
 * - Variant choice by Thompson sampling on Beta(1 + returns, 1 + misses) per
 *   template variant. A variant with fewer than 200 matured sends keeps at
 *   least 5% of traffic.
 * - Send time: the student's usual active IST hours, else the global ones.
 * - Trigger pruning: see shouldPauseTrigger.
 */
import {
  ALWAYS_ON_TEMPLATE_KEYS,
  fillVariables,
  isNumericVar,
  NUDGE_TEMPLATES,
  type NudgeTemplate,
  type NudgeVariant,
  type NudgeVars,
  type VariantId,
  variablesIn,
} from "./templates";

export type NudgeChannel = "push" | "email";

const IST_OFFSET_MIN = 5 * 60 + 30;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const GUARDRAILS = {
  pushPerDay: 1,
  pushPerWeek: 3,
  emailPerWeek: 1,
  dedupeDays: 14,
  awayHours: 20,
  /** Streak-at-risk is the one trigger allowed this late. */
  streakWindow: [19 * 60, 22 * 60] as [number, number],
  /** A send counts as a success when the student came back (or clicked) within this long. */
  rewardWindowHours: 48,
} as const;

export const BANDIT = {
  /** Minimum share of traffic for a variant until it has `minSends` matured sends. */
  floor: 0.05,
  minSends: 200,
} as const;

export const PRUNING = {
  minSends: 300,
  maxUnsubRate: 0.01,
  /** Baseline needs at least this many sends to be trusted; else the global rate is used. */
  minBaselineSends: 50,
} as const;

// ─── Time ──────────────────────────────────────────────────────────────────

export interface IstInfo {
  /** Minutes since IST midnight, 0 to 1439. */
  minute: number;
  hour: number;
  /** 0 = Sunday. */
  weekday: number;
  /** YYYY-MM-DD */
  date: string;
  /** MM-DD */
  monthDay: string;
}

export function istInfo(now: Date): IstInfo {
  const shifted = new Date(now.getTime() + IST_OFFSET_MIN * 60_000);
  const minute = shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
  const date = shifted.toISOString().slice(0, 10);
  return { minute, hour: Math.floor(minute / 60), weekday: shifted.getUTCDay(), date, monthDay: date.slice(5) };
}

/** The instant IST midnight started the day containing `now`. */
export function istDayStart(now: Date): Date {
  const shifted = now.getTime() + IST_OFFSET_MIN * 60_000;
  return new Date(Math.floor(shifted / DAY_MS) * DAY_MS - IST_OFFSET_MIN * 60_000);
}

/** "HH:MM" to minutes, or null. */
export function parseClock(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

export function formatClock(minutes: number): string {
  const m = ((Math.floor(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

// ─── Settings ─────────────────────────────────────────────────────────────

export interface PausedTrigger {
  at: string;
  reason: string;
  /** "auto" when the pruner paused it, else the admin's profile id. */
  by: string;
}

export interface NudgeSettings {
  autopilot: boolean;
  pushDailyCap: number;
  emailDailyCap: number;
  /** Minutes from IST midnight. */
  quietStart: number;
  quietEnd: number;
  emailEnabled: boolean;
  /** Turned off by an admin. */
  disabledTemplates: string[];
  /** Paused by the pruner (or an admin); "resume" clears the entry. */
  paused: Record<string, PausedTrigger>;
}

export const DEFAULT_SETTINGS: NudgeSettings = {
  autopilot: false,
  pushDailyCap: 500,
  emailDailyCap: 200,
  quietStart: 22 * 60 + 30,
  quietEnd: 8 * 60 + 30,
  emailEnabled: true,
  disabledTemplates: [],
  paused: {},
};

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "string" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

/** Validates stored or submitted settings. Unknown template keys are dropped. */
export function normalizeSettings(raw: unknown, autopilot?: boolean): NudgeSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const known = new Set(NUDGE_TEMPLATES.map((t) => t.key));
  const minutes = (v: unknown, fallback: number) =>
    typeof v === "number" ? clampInt(v, 0, 1439, fallback) : (parseClock(v) ?? fallback);
  const paused: Record<string, PausedTrigger> = {};
  if (r.paused && typeof r.paused === "object") {
    for (const [key, value] of Object.entries(r.paused as Record<string, unknown>)) {
      if (!known.has(key) || !value || typeof value !== "object") continue;
      const v = value as Record<string, unknown>;
      paused[key] = {
        at: typeof v.at === "string" ? v.at : new Date(0).toISOString(),
        reason: typeof v.reason === "string" ? v.reason.slice(0, 300) : "",
        by: typeof v.by === "string" ? v.by.slice(0, 64) : "auto",
      };
    }
  }
  return {
    autopilot: autopilot ?? r.autopilot === true,
    pushDailyCap: clampInt(r.pushDailyCap, 0, 100_000, DEFAULT_SETTINGS.pushDailyCap),
    emailDailyCap: clampInt(r.emailDailyCap, 0, 20_000, DEFAULT_SETTINGS.emailDailyCap),
    quietStart: minutes(r.quietStart, DEFAULT_SETTINGS.quietStart),
    quietEnd: minutes(r.quietEnd, DEFAULT_SETTINGS.quietEnd),
    emailEnabled: r.emailEnabled !== false,
    disabledTemplates: Array.isArray(r.disabledTemplates)
      ? [...new Set(r.disabledTemplates.filter((k): k is string => typeof k === "string" && known.has(k)))]
      : [],
    paused,
  };
}

/** Quiet hours wrap past midnight when start > end (the default 22:30 to 08:30). */
export function isQuietMinute(minute: number, settings: Pick<NudgeSettings, "quietStart" | "quietEnd">): boolean {
  const { quietStart: s, quietEnd: e } = settings;
  if (s === e) return false;
  return s < e ? minute >= s && minute < e : minute >= s || minute < e;
}

function inRange(minute: number, [start, end]: readonly [number, number]): boolean {
  return start <= end ? minute >= start && minute < end : minute >= start || minute < end;
}

/** True while the template may go out: its own window, its weekdays, outside quiet hours. */
export function windowOpen(template: NudgeTemplate, now: Date, settings: NudgeSettings): boolean {
  const ist = istInfo(now);
  if (template.days && !template.days.includes(ist.weekday)) return false;
  if (template.trigger === "streak") return inRange(ist.minute, GUARDRAILS.streakWindow);
  if (isQuietMinute(ist.minute, settings)) return false;
  return inRange(ist.minute, template.window);
}

/** IST hours (0-23) where the template could go out today, ignoring weekdays. */
export function windowHours(template: NudgeTemplate, settings: NudgeSettings): number[] {
  const out: number[] = [];
  const range = template.trigger === "streak" ? GUARDRAILS.streakWindow : template.window;
  for (let h = 0; h < 24; h++) {
    const minute = h * 60 + 30;
    if (!inRange(minute, range)) continue;
    if (template.trigger !== "streak" && isQuietMinute(minute, settings)) continue;
    out.push(h);
  }
  return out;
}

// ─── Student stats ────────────────────────────────────────────────────────

export interface SendRecord {
  /** Template key; engagement-cron reminders use "engagement:<KIND>". */
  templateKey: string;
  channel: NudgeChannel;
  at: Date;
}

/** Everything the engine needs to know about one student. Loaded by ./stats.ts. */
export interface UserNudgeStats {
  profileId: string;
  vars: NudgeVars;
  lastSeenAt: Date | null;
  createdAt: Date;
  onboardingCompleted: boolean;
  verified: boolean;
  collegeNotPicked: boolean;
  birthdayToday: boolean;
  /** Qualified yesterday, nothing yet today. vars.streak holds the length. */
  streakAtRisk: boolean;
  hasPosted: boolean;
  pushable: boolean;
  emailable: boolean;
  remindersEnabled: boolean;
  /** Nudges SENT in the last 14+ days and engagement reminders in the last 7. */
  history: SendRecord[];
  /** Activity count per IST hour (24 entries), when known. */
  activeHours?: number[];
  /** Per-student destination for a template (e.g. the exact next lecture); else the template URL. */
  urls?: Partial<Record<string, string>>;
}

/** A member seen this recently is on the app now; new-member nudges leave them alone. */
export const NEW_MEMBER_QUIET_HOURS = 6;

/** Whole days since the last visit (or since sign-up when never seen). */
export function daysAway(stats: Pick<UserNudgeStats, "lastSeenAt" | "createdAt">, now: Date): number {
  const ref = stats.lastSeenAt ?? stats.createdAt;
  return Math.max(0, Math.floor((now.getTime() - ref.getTime()) / DAY_MS));
}

/** True when the 30-day "we'll stop" nudge went out after the last visit. */
export function isStopped(stats: Pick<UserNudgeStats, "history" | "lastSeenAt">): boolean {
  const last = stats.history
    .filter((h) => h.templateKey === "inactive_30d")
    .reduce<Date | null>((acc, h) => (!acc || h.at > acc ? h.at : acc), null);
  if (!last) return false;
  return !stats.lastSeenAt || stats.lastSeenAt < last;
}

export function conditionMet(template: NudgeTemplate, stats: UserNudgeStats, now: Date): boolean {
  const away = daysAway(stats, now);
  const seenOnce = Boolean(stats.lastSeenAt);
  const ageHours = (now.getTime() - stats.createdAt.getTime()) / HOUR_MS;
  const offAppNow = !stats.lastSeenAt || now.getTime() - stats.lastSeenAt.getTime() >= NEW_MEMBER_QUIET_HOURS * HOUR_MS;
  switch (template.condition) {
    case "away_3_7":
      return seenOnce && away >= 3 && away < 7;
    case "away_7_14":
      return seenOnce && away >= 7 && away < 14;
    case "away_14_30":
      return seenOnce && away >= 14 && away < 30;
    case "away_30_45":
      return seenOnce && away >= 30 && away < 45;
    case "away_1_plus":
      return seenOnce && stats.onboardingCompleted && away >= 1;
    case "streak_at_risk":
      return stats.streakAtRisk;
    case "unread_chats":
      return (stats.vars.unread ?? 0) > 0;
    case "season_almost_done": {
      const left = stats.vars.challenges_left ?? 0;
      return left >= 1 && left <= 2;
    }
    case "season_last_days": {
      const days = stats.vars.season_days_left ?? 0;
      return days >= 1 && days <= 3 && (stats.vars.challenges_left ?? 0) > 0;
    }
    case "onboarding_unfinished": {
      const age = (now.getTime() - stats.createdAt.getTime()) / DAY_MS;
      return !stats.onboardingCompleted && age >= 1 && age < 30;
    }
    case "college_not_picked":
      return stats.onboardingCompleted && stats.collegeNotPicked;
    case "not_verified": {
      const age = (now.getTime() - stats.createdAt.getTime()) / DAY_MS;
      return stats.onboardingCompleted && !stats.verified && !stats.collegeNotPicked && age >= 3;
    }
    case "birthday_today":
      return stats.birthdayToday;
    case "first_week": {
      const age = (now.getTime() - stats.createdAt.getTime()) / DAY_MS;
      return stats.onboardingCompleted && !stats.hasPosted && age >= 2 && age < 7;
    }
    case "day1":
      return ageHours >= 18 && ageHours < 48 && offAppNow;
    case "day2":
      return ageHours >= 36 && ageHours < 72 && offAppNow && stats.onboardingCompleted && !stats.collegeNotPicked;
    case "new_member_week":
      return ageHours >= 6 && ageHours < 7 * 24 && offAppNow;
    case "course_idle":
      return offAppNow && (stats.vars.course_idle_days ?? 0) > 0;
    case "none":
      return stats.onboardingCompleted;
  }
}

/** Numeric variables a piece of copy uses. */
export function numericVarsIn(...texts: (string | null | undefined)[]): string[] {
  return variablesIn(...texts).filter(isNumericVar);
}

/** Every number the copy uses must be a real count above 0. */
export function countsPresent(names: string[], vars: NudgeVars): boolean {
  return names.every((name) => {
    if (!isNumericVar(name)) return true;
    const n = vars[name];
    return typeof n === "number" && Number.isFinite(n) && n > 0;
  });
}

export function variantEligible(
  template: NudgeTemplate,
  variant: NudgeVariant,
  vars: NudgeVars,
  channel: NudgeChannel = "push"
): boolean {
  const texts: (string | undefined)[] = [variant.title, variant.body];
  if (channel === "email") {
    if (!template.email) return false;
    texts.push(variant.emailSubject ?? template.email.subject, template.email.preheader, template.email.heading, template.email.body);
  }
  return countsPresent(numericVarsIn(...texts), vars);
}

/** Null when the template fits the student; otherwise why not. Channel-independent checks only. */
export function templateBlocker(template: NudgeTemplate, stats: UserNudgeStats, now: Date): string | null {
  if (!conditionMet(template, stats, now)) return "condition";
  const vars = stats.vars;
  for (const name of template.requires ?? []) {
    const n = vars[name];
    if (typeof n !== "number" || !(n > 0)) return "zero_count";
  }
  const count = (name: string) => {
    const n = vars[name as keyof NudgeVars];
    return typeof n === "number" && Number.isFinite(n) ? n : 0;
  };
  for (const [name, min] of Object.entries(template.minCounts ?? {})) {
    if (count(name) < (min ?? 0)) return "below_min";
  }
  for (const [name, max] of Object.entries(template.maxCounts ?? {})) {
    if (max !== undefined && count(name) >= max) return "above_max";
  }
  if (template.missedYou && stats.lastSeenAt && now.getTime() - stats.lastSeenAt.getTime() < GUARDRAILS.awayHours * HOUR_MS) {
    return "seen_recently";
  }
  if (!template.variants.some((v) => variantEligible(template, v, vars, "push"))) return "zero_count";
  return null;
}

/** Null when the student may get one more nudge on this channel now. */
export function capBlocker(history: SendRecord[], channel: NudgeChannel, now: Date): string | null {
  const dayStart = istDayStart(now).getTime();
  const weekAgo = now.getTime() - 7 * DAY_MS;
  const same = history.filter((h) => h.channel === channel);
  if (channel === "push") {
    if (same.filter((h) => h.at.getTime() >= dayStart).length >= GUARDRAILS.pushPerDay) return "push_daily_cap";
    if (same.filter((h) => h.at.getTime() >= weekAgo).length >= GUARDRAILS.pushPerWeek) return "push_weekly_cap";
    return null;
  }
  if (same.filter((h) => h.at.getTime() >= weekAgo).length >= GUARDRAILS.emailPerWeek) return "email_weekly_cap";
  return null;
}

/** True when the same template went to the student (any channel) in the last 14 days. */
export function isDuplicate(history: SendRecord[], templateKey: string, now: Date): boolean {
  const since = now.getTime() - GUARDRAILS.dedupeDays * DAY_MS;
  return history.some((h) => h.templateKey === templateKey && h.at.getTime() >= since);
}

// ─── Thompson sampling ───────────────────────────────────────────────────

export interface ArmStats {
  /** Matured sends: older than the reward window, or already rewarded. */
  sends: number;
  successes: number;
}

export function armKey(templateKey: string, variant: string): string {
  return `${templateKey}:${variant}`;
}

/** Small seeded PRNG (mulberry32) so tests and dry runs are reproducible. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleNormal(rng: () => number): number {
  let u = 0;
  while (u <= Number.EPSILON) u = rng();
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Gamma(shape, 1) by Marsaglia and Tsang. */
export function sampleGamma(shape: number, rng: () => number): number {
  if (shape < 1) {
    const u = Math.max(rng(), Number.EPSILON);
    return sampleGamma(shape + 1, rng) * u ** (1 / shape);
  }
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x: number;
    let v: number;
    do {
      x = sampleNormal(rng);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = rng();
    if (u < 1 - 0.0331 * x ** 4) return d * v;
    if (Math.log(Math.max(u, Number.EPSILON)) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

export function sampleBeta(alpha: number, beta: number, rng: () => number): number {
  const x = sampleGamma(alpha, rng);
  const y = sampleGamma(beta, rng);
  return x + y === 0 ? 0.5 : x / (x + y);
}

/** Posterior mean of Beta(1 + successes, 1 + failures). */
export function posteriorMean(arm: ArmStats | undefined): number {
  const s = arm?.successes ?? 0;
  const n = arm?.sends ?? 0;
  return (1 + s) / (2 + n);
}

/**
 * Picks a variant. Variants with fewer than BANDIT.minSends matured sends each
 * get a BANDIT.floor share first (so none is starved before it has data); the
 * rest of the traffic goes to the highest Beta draw.
 */
export function chooseVariant(
  variantIds: VariantId[],
  arms: Record<string, ArmStats>,
  templateKey: string,
  rng: () => number,
  options: { floor?: number; minSends?: number } = {}
): VariantId {
  if (variantIds.length === 0) throw new Error("No variants to choose from");
  if (variantIds.length === 1) return variantIds[0];
  const floor = options.floor ?? BANDIT.floor;
  const minSends = options.minSends ?? BANDIT.minSends;

  const young = variantIds.filter((v) => (arms[armKey(templateKey, v)]?.sends ?? 0) < minSends);
  const r = rng();
  if (young.length > 0 && r < floor * young.length) {
    return young[Math.min(young.length - 1, Math.floor(r / floor))];
  }

  let best = variantIds[0];
  let bestDraw = -1;
  for (const v of variantIds) {
    const arm = arms[armKey(templateKey, v)];
    const s = arm?.successes ?? 0;
    const n = arm?.sends ?? 0;
    const draw = sampleBeta(1 + s, 1 + Math.max(0, n - s), rng);
    if (draw > bestDraw) {
      bestDraw = draw;
      best = v;
    }
  }
  return best;
}

// ─── Send time ───────────────────────────────────────────────────────────

/** The `topN` busiest hours, or null with fewer than `minSamples` data points. */
export function preferredHours(hist: number[] | undefined, topN = 4, minSamples = 5): number[] | null {
  if (!hist || hist.length !== 24) return null;
  const total = hist.reduce((a, b) => a + b, 0);
  if (total < minSamples) return null;
  return hist
    .map((count, hour) => ({ count, hour }))
    .filter((h) => h.count > 0)
    .sort((a, b) => b.count - a.count || a.hour - b.hour)
    .slice(0, topN)
    .map((h) => h.hour);
}

/**
 * True when now is a good hour for this student: one of their usual active
 * hours (plus or minus one), else one of the global best hours. When none of
 * those hours falls inside the template's window at all, any window hour is
 * fine, so a student who is only active at 2am still gets daytime nudges.
 */
export function sendTimeOk(nowHour: number, allowedHours: number[], userHist?: number[], globalHist?: number[]): boolean {
  const pref = preferredHours(userHist) ?? preferredHours(globalHist, 6, 20);
  if (!pref) return true;
  const near = new Set<number>();
  for (const h of pref) for (const d of [-1, 0, 1]) near.add((h + d + 24) % 24);
  const candidates = allowedHours.filter((h) => near.has(h));
  if (candidates.length === 0) return true;
  return candidates.includes(nowHour);
}

// ─── Rendering ───────────────────────────────────────────────────────────

export interface RenderedEmailContent {
  subject: string;
  preheader: string;
  heading: string;
  body: string;
  buttonLabel: string;
  buttonUrl: string;
}

export interface RenderedNudge {
  title: string;
  body: string;
  /** Email content with counts filled. {{first_name}} and {{college}} are left for render.ts, which escapes them. */
  email: RenderedEmailContent | null;
}

const EMAIL_KEEP = ["first_name", "college"] as const;

/** "your college posted..." reads wrong at the start of a line; fallbacks are lower case. */
export function capitalizeFirst(text: string): string {
  return text.replace(/^(\s*)([a-z])/, (_m, space: string, ch: string) => space + ch.toUpperCase());
}

export function renderNudge(template: NudgeTemplate, variant: NudgeVariant, vars: NudgeVars, url = template.url): RenderedNudge {
  const title = capitalizeFirst(fillVariables(variant.title, vars)).slice(0, 120);
  const body = capitalizeFirst(fillVariables(variant.body, vars)).slice(0, 240);
  const email = template.email
    ? {
        subject: fillVariables(variant.emailSubject ?? template.email.subject, vars, EMAIL_KEEP),
        preheader: fillVariables(template.email.preheader, vars, EMAIL_KEEP),
        heading: fillVariables(template.email.heading, vars, EMAIL_KEEP),
        body: fillVariables(template.email.body, vars, EMAIL_KEEP),
        buttonLabel: template.email.buttonLabel,
        buttonUrl: url,
      }
    : null;
  return { title, body, email };
}

// ─── Planning ────────────────────────────────────────────────────────────

export interface PlanContext {
  now: Date;
  settings: NudgeSettings;
  arms: Record<string, ArmStats>;
  rng: () => number;
  /** Activity per IST hour across all students, for the send-time fallback. */
  globalHours?: number[];
  /** Channels the caller allows (global caps already reached turn one off). */
  channels: { push: boolean; email: boolean };
  /** Manual sends: one fixed template, no windows, no send-time learning, disabled/paused ignored. */
  onlyTemplate?: string;
  templates?: NudgeTemplate[];
}

export type NudgePlan =
  | {
      ok: true;
      template: NudgeTemplate;
      variant: VariantId;
      channel: NudgeChannel;
      rendered: RenderedNudge;
      /** In-app destination for this student: stats.urls for the template, else the template URL. */
      url: string;
    }
  | { ok: false; reason: string };

function pickChannel(template: NudgeTemplate, stats: UserNudgeStats, ctx: PlanContext): NudgeChannel | string {
  let reason = "no_channel";
  if (ctx.channels.push) {
    if (!stats.pushable) reason = "not_pushable";
    else if (!stats.remindersEnabled) reason = "reminders_off";
    else {
      const cap = capBlocker(stats.history, "push", ctx.now);
      if (!cap) return "push";
      reason = cap;
    }
  }
  if (ctx.channels.email && ctx.settings.emailEnabled && template.email) {
    if (!stats.emailable) return ctx.channels.push ? reason : "not_emailable";
    const cap = capBlocker(stats.history, "email", ctx.now);
    if (!cap) return "email";
    return cap;
  }
  return reason;
}

/**
 * Picks at most one nudge for one student: the highest-priority template that
 * is open, not a repeat, true for this student, and reachable on a channel
 * under the caps. Returns the reason for the first blocker otherwise.
 */
export function planNudge(stats: UserNudgeStats, ctx: PlanContext): NudgePlan {
  if (isStopped(stats)) return { ok: false, reason: "stopped_after_30d" };

  const all = ctx.templates ?? NUDGE_TEMPLATES;
  const manual = Boolean(ctx.onlyTemplate);
  const pool = manual
    ? all.filter((t) => t.key === ctx.onlyTemplate)
    : all
        .filter((t) => !ctx.settings.disabledTemplates.includes(t.key) && !ctx.settings.paused[t.key])
        .sort((a, b) => b.priority - a.priority);
  if (pool.length === 0) return { ok: false, reason: manual ? "unknown_template" : "no_templates" };

  const ist = istInfo(ctx.now);
  let firstReason: string | null = null;
  const note = (r: string) => {
    if (!firstReason) firstReason = r;
  };

  for (const template of pool) {
    if (!manual && !windowOpen(template, ctx.now, ctx.settings)) {
      note("window_closed");
      continue;
    }
    if (isDuplicate(stats.history, template.key, ctx.now)) {
      note("duplicate");
      continue;
    }
    const blocker = templateBlocker(template, stats, ctx.now);
    if (blocker) {
      note(blocker);
      continue;
    }
    const channel = pickChannel(template, stats, ctx);
    if (channel !== "push" && channel !== "email") {
      note(channel);
      continue;
    }
    if (!manual && !sendTimeOk(ist.hour, windowHours(template, ctx.settings), stats.activeHours, ctx.globalHours)) {
      note("not_usual_hour");
      continue;
    }
    const eligible = template.variants.filter((v) => variantEligible(template, v, stats.vars, channel));
    if (eligible.length === 0) {
      note("zero_count");
      continue;
    }
    const variantId = chooseVariant(
      eligible.map((v) => v.id),
      ctx.arms,
      template.key,
      ctx.rng
    );
    const variant = eligible.find((v) => v.id === variantId) ?? eligible[0];
    const own = stats.urls?.[template.key];
    const url = own?.startsWith("/") && !own.startsWith("//") ? own : template.url;
    return { ok: true, template, variant: variant.id, channel, rendered: renderNudge(template, variant, stats.vars, url), url };
  }
  return { ok: false, reason: firstReason ?? "nothing_to_say" };
}

// ─── Autopilot mode ─────────────────────────────────────────────────────

export type AutopilotMode = "all" | "new_members";

/** Members up to this old are "new" for the new-member autopilot. */
export const NEW_MEMBER_MAX_DAYS = 7;

/**
 * Which autopilot runs. The main switch wins; else the new-member switch; a
 * dry run with both off previews the main autopilot (as before) unless asked
 * for the new-member pass.
 */
export function autopilotMode(
  settings: { autopilot: boolean; newMemberAutopilot: boolean },
  dryRun: boolean,
  requested?: AutopilotMode
): AutopilotMode | null {
  if (settings.autopilot) return requested ?? "all";
  if (settings.newMemberAutopilot && requested !== "all") return "new_members";
  if (dryRun) return requested ?? "all";
  return null;
}

/** The templates a mode may send. "new_members" also covers reminders about an unfinished course. */
export function templatesForMode(mode: AutopilotMode) {
  const keys = new Set<string>(ALWAYS_ON_TEMPLATE_KEYS);
  return mode === "new_members" ? NUDGE_TEMPLATES.filter((t) => keys.has(t.key)) : NUDGE_TEMPLATES;
}

// ─── Trigger pruning ─────────────────────────────────────────────────────

export interface TriggerHealth {
  templateKey: string;
  /** Matured sends and returns in the last 7 days. */
  recentSends: number;
  recentReturns: number;
  recentUnsubs: number;
  /** Matured sends and returns in the 28 days before that. */
  baselineSends: number;
  baselineReturns: number;
}

/**
 * Pause a trigger when, over at least 300 recent sends, its return rate is
 * below its own baseline (or the global rate when it has no baseline yet) and
 * more than 1% of recipients unsubscribed or turned reminders off.
 */
export function shouldPauseTrigger(h: TriggerHealth, globalRecentRate: number): { pause: boolean; reason: string } {
  if (h.recentSends < PRUNING.minSends) return { pause: false, reason: "not_enough_sends" };
  const rate = h.recentReturns / h.recentSends;
  const baseline =
    h.baselineSends >= PRUNING.minBaselineSends ? h.baselineReturns / h.baselineSends : globalRecentRate;
  const unsubRate = h.recentUnsubs / h.recentSends;
  if (rate < baseline && unsubRate > PRUNING.maxUnsubRate) {
    return {
      pause: true,
      reason: `Return rate ${(rate * 100).toFixed(1)}% is below its baseline ${(baseline * 100).toFixed(1)}%, and ${(unsubRate * 100).toFixed(1)}% unsubscribed over ${h.recentSends} sends in 7 days.`,
    };
  }
  return { pause: false, reason: "healthy" };
}
