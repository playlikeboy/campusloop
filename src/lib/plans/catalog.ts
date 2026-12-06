/**
 * CampusLoop Plus and Pro: one-time passes, never auto-renew.
 *
 * The single source of truth for plan names, prices, pass lengths and perks.
 * Pure data and pure helpers only, so client components (pricing page, flair,
 * locked-perk prompts) can import it. Amounts are always picked server-side
 * from this table; the client never sends a price.
 */

export type PlanId = "FREE" | "PLUS" | "PRO";
export type PaidPlanId = Exclude<PlanId, "FREE">;
export type PlanPeriod = "MONTH" | "YEAR";
export type Currency = "INR" | "USD";

/** Days a pass lasts. */
export const PERIOD_DAYS: Record<PlanPeriod, number> = { MONTH: 30, YEAR: 365 };

/**
 * Prices in the smallest currency unit (paise / cents), which is what
 * Razorpay takes. ₹49 = 4900, $2.99 = 299.
 */
export const PLAN_PRICES: Record<PaidPlanId, Record<PlanPeriod, Record<Currency, number>>> = {
  PLUS: {
    MONTH: { INR: 4_900, USD: 299 },
    YEAR: { INR: 39_900, USD: 2_400 },
  },
  PRO: {
    MONTH: { INR: 14_900, USD: 699 },
    YEAR: { INR: 1_19_900, USD: 5_900 },
  },
};

/** Ranking used for upgrade checks. */
export const PLAN_RANK: Record<PlanId, number> = { FREE: 0, PLUS: 1, PRO: 2 };

export const PLAN_LABEL: Record<PlanId, string> = { FREE: "Free", PLUS: "Plus", PRO: "Pro" };

export type Perk =
  | "flair"
  | "profile_themes"
  | "monthly_streak_freezes"
  | "double_lp"
  | "more_ai_chats"
  | "longer_stories"
  | "post_boost"
  | "profile_insights"
  | "unlimited_crush_picks"
  | "ai_study_tools"
  | "certificate_download"
  | "priority_support";

const PLUS_PERKS: Perk[] = [
  "flair",
  "profile_themes",
  "monthly_streak_freezes",
  "double_lp",
  "more_ai_chats",
  "longer_stories",
];

const PRO_PERKS: Perk[] = [
  ...PLUS_PERKS,
  "post_boost",
  "profile_insights",
  "unlimited_crush_picks",
  "ai_study_tools",
  "certificate_download",
  "priority_support",
];

export const PLAN_PERKS: Record<PlanId, ReadonlySet<Perk>> = {
  FREE: new Set(),
  PLUS: new Set(PLUS_PERKS),
  PRO: new Set(PRO_PERKS),
};

/** Copy for the pricing page and locked-perk prompts. Order matters: it is display order. */
export const PERK_COPY: Record<Perk, { title: string; blurb: string }> = {
  flair: { title: "Plus / Pro flair", blurb: "a lil badge next to your name on posts, comments and your profile" },
  profile_themes: { title: "Profile themes", blurb: "6 accent themes + an animated ring around your pfp" },
  monthly_streak_freezes: { title: "2 streak freezes / month", blurb: "miss a day, keep the streak. on us" },
  double_lp: { title: "2x Loop Points", blurb: "double LP from events and Play quests" },
  more_ai_chats: { title: "More Loopy chats", blurb: "3x daily chats on Plus, 10x on Pro" },
  longer_stories: { title: "Longer stories", blurb: "stories stay up 48h on Plus, 72h on Pro" },
  post_boost: { title: "Weekly post boost", blurb: "push one post up your campus feed for 24h, every week" },
  profile_insights: { title: "Profile insights", blurb: "30-day reach, profile views, top posts, follower growth. no stalker lists" },
  unlimited_crush_picks: { title: "Unlimited crush picks", blurb: "no weekly cap on Secret Crush, 25 active slots" },
  ai_study_tools: { title: "AI study tools", blurb: "summarise + quiz me on course lectures (and notes with a write-up)" },
  certificate_download: { title: "Certificate downloads", blurb: "HD image of your course certificates, with a verify link" },
  priority_support: { title: "Priority support", blurb: "your Pro badge shows on your account when you reach out to us" },
};

/** Loopy chat replies per rolling 24h. Free is the existing LIMITS.chatPerUserPerDay. */
export const AI_CHAT_DAILY: Record<PlanId, number> = { FREE: 40, PLUS: 120, PRO: 400 };

/** Story lifetime in hours. */
export const STORY_HOURS: Record<PlanId, number> = { FREE: 24, PLUS: 48, PRO: 72 };

/** AI study tool uses (summarise + quiz combined) per IST day. */
export const AI_STUDY_DAILY: Record<PlanId, number> = { FREE: 0, PLUS: 0, PRO: 20 };

/** Secret Crush: active slots and new picks per rolling 7 days. Infinity = no cap. */
export const CRUSH_LIMITS: Record<PlanId, { slots: number; weeklyAttempts: number }> = {
  FREE: { slots: 5, weeklyAttempts: 5 },
  PLUS: { slots: 5, weeklyAttempts: 5 },
  PRO: { slots: 25, weeklyAttempts: Number.POSITIVE_INFINITY },
};

/** Streak freezes granted per calendar month, and the most a member may hold. */
export const PLAN_MONTHLY_FREEZES = 2;
export const PLAN_FREEZE_HOLD_MAX = 4;

/** Pro post boost. */
export const BOOST_HOURS = 24;
export const BOOST_MULTIPLIER = 4;

/** Admin-only test charge: ₹1 for a one-day Plus pass. Never shown to members. */
export const TEST_PRICE_INR = 100;
export const TEST_PASS_DAYS = 1;

export function priceFor(plan: PaidPlanId, period: PlanPeriod, currency: Currency): number {
  return PLAN_PRICES[plan][period][currency];
}

/** Whole-unit price string, e.g. "₹1,199" or "$2.99". */
export function formatPrice(minor: number, currency: Currency): string {
  if (currency === "INR") {
    const rupees = minor / 100;
    return `₹${rupees.toLocaleString("en-IN", { maximumFractionDigits: rupees % 1 ? 2 : 0 })}`;
  }
  const dollars = minor / 100;
  return `$${dollars % 1 ? dollars.toFixed(2) : dollars.toFixed(0)}`;
}

/** Percent saved by buying a year instead of twelve months, rounded down. */
export function yearlySavingPercent(plan: PaidPlanId, currency: Currency): number {
  const monthly = PLAN_PRICES[plan].MONTH[currency];
  const yearly = PLAN_PRICES[plan].YEAR[currency];
  const twelve = (monthly * PERIOD_DAYS.YEAR) / PERIOD_DAYS.MONTH;
  return Math.max(0, Math.floor(((twelve - yearly) / twelve) * 100));
}

export function isPaidPlan(value: unknown): value is PaidPlanId {
  return value === "PLUS" || value === "PRO";
}

export function isPlanPeriod(value: unknown): value is PlanPeriod {
  return value === "MONTH" || value === "YEAR";
}

/**
 * Currency rule: INR when the member's college is in India, or the college is
 * unknown and the request comes from India (CF-IPCountry). USD otherwise.
 */
export function decideCurrency(input: { collegeCountry?: string | null; ipCountry?: string | null }): Currency {
  const college = input.collegeCountry?.trim().toUpperCase() || null;
  if (college) return college === "IN" ? "INR" : "USD";
  return input.ipCountry?.trim().toUpperCase() === "IN" ? "INR" : "USD";
}

/** Plan fields as stored on user_profiles. */
export interface PlanHolder {
  plan?: string | null;
  planExpiresAt?: Date | string | null;
}

/** The plan in force right now: FREE once the pass has expired. */
export function activePlan(holder: PlanHolder | null | undefined, now: Date = new Date()): PlanId {
  if (!holder || !isPaidPlan(holder.plan) || !holder.planExpiresAt) return "FREE";
  const expires = new Date(holder.planExpiresAt);
  return expires.getTime() > now.getTime() ? holder.plan : "FREE";
}

export function hasPerk(holder: PlanHolder | null | undefined, perk: Perk, now: Date = new Date()): boolean {
  return PLAN_PERKS[activePlan(holder, now)].has(perk);
}

/** The cheapest plan that unlocks a perk, for "get Plus to unlock" prompts. */
export function planForPerk(perk: Perk): PaidPlanId {
  return PLAN_PERKS.PLUS.has(perk) ? "PLUS" : "PRO";
}
