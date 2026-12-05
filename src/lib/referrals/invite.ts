/**
 * Invite links: `/join?invite=<username>` (also `?ref=<username>`).
 *
 * Pure helpers shared by the `/join` route handler and onboarding. Kept free of
 * database imports so both the edge route and unit tests can use them.
 */

/** Set by `/join`. Holds the inviter's username for 7 days. */
export const INVITE_COOKIE = "cl_referred_by";
/** Set by `/s/[slug]` and the `?ref=` tracker. Used when no invite cookie exists. */
export const REF_COOKIE = "campusloop_ref";
export const INVITE_COOKIE_MAX_AGE = 7 * 24 * 60 * 60;

const USERNAME_PATTERN = /^[a-z0-9_]{3,30}$/;
const PASS_THROUGH_PARAMS = ["college", "domain", "utm_source", "utm_medium", "utm_campaign", "utm_content"];

/** Normalises an invite code to a username, or null when it cannot be one. */
export function cleanInviteCode(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const code = raw.trim().toLowerCase().replace(/^@/, "");
  return USERNAME_PATTERN.test(code) ? code : null;
}

/** The inviter to credit: the explicit invite wins over a generic `?ref=` click. */
export function pickInviter(inviteCookie?: string | null, refCookie?: string | null): string | null {
  return cleanInviteCode(inviteCookie) ?? cleanInviteCode(refCookie);
}

/** Where `/join` sends the visitor, keeping the college hint, return path and UTM tags. */
export function buildJoinTarget(params: URLSearchParams): string {
  const base = params.get("mode") === "signin" ? "/sign-in" : "/sign-up";
  const out = new URLSearchParams();
  const returnTo = params.get("returnTo") || params.get("returnUrl");
  if (returnTo?.startsWith("/") && !returnTo.startsWith("//")) out.set("returnTo", returnTo);
  for (const key of PASS_THROUGH_PARAMS) {
    const value = params.get(key);
    if (value) out.set(key, value.slice(0, 120));
  }
  const query = out.toString();
  return query ? `${base}?${query}` : base;
}

/** Most invites one member can have credited in any 24 hours. */
export const REFERRAL_DAILY_CREDIT_CAP = 20;

const GMAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);

/**
 * An email address reduced to the mailbox it delivers to: lowercase, no
 * `+tag`, and for Gmail no dots in the local part (Gmail ignores them).
 * Returns null when the input is not an address.
 */
export function normalizeEmail(raw: string | null | undefined): { local: string; domain: string } | null {
  if (!raw || typeof raw !== "string") return null;
  const value = raw.trim().toLowerCase();
  const at = value.lastIndexOf("@");
  if (at <= 0) return null;
  let local = value.slice(0, at).split("+")[0] ?? "";
  let domain = value.slice(at + 1);
  if (!local || !domain) return null;
  if (GMAIL_DOMAINS.has(domain)) {
    domain = "gmail.com";
    local = local.replace(/\./g, "");
  }
  return { local, domain };
}

/**
 * True when two addresses are very likely the same person: the same mailbox
 * after normalisation, or the same normalised local part on another provider
 * (riya.k@gmail.com and riyak@outlook.com).
 */
export function looksLikeSamePerson(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = normalizeEmail(a);
  const y = normalizeEmail(b);
  if (!x || !y) return false;
  const bare = (local: string) => local.replace(/[._-]/g, "");
  return bare(x.local) === bare(y.local);
}

export interface InviteParty {
  id: string;
  userId: string;
  email: string | null;
  status: string;
  isAi?: boolean;
}

export type InviteCreditDecision = { ok: true } | { ok: false; reason: string };

/**
 * Anti-abuse checks for crediting an invite. An invite counts when the invited
 * member finishes onboarding with any email, so these checks are what stop one
 * person farming Loop Points with a second account. The daily cap and the
 * once-per-invite rule are enforced atomically in the database
 * (src/lib/referrals/credit.ts); this function covers everything else.
 */
export function checkInviteCredit(input: { inviter: InviteParty | null; invited: InviteParty }): InviteCreditDecision {
  const { inviter, invited } = input;
  if (!inviter) return { ok: false, reason: "no_inviter" };
  if (inviter.id === invited.id || inviter.userId === invited.userId) return { ok: false, reason: "self" };
  if (inviter.isAi) return { ok: false, reason: "ai_inviter" };
  if (inviter.status !== "ACTIVE") return { ok: false, reason: "inviter_not_active" };
  if (invited.status !== "ACTIVE") return { ok: false, reason: "invited_not_active" };
  if (looksLikeSamePerson(inviter.email, invited.email)) return { ok: false, reason: "same_email" };
  return { ok: true };
}

/** The public invite link for a username. */
export function inviteUrl(username: string, origin = "https://campusloop.space"): string {
  return `${origin}/join?invite=${encodeURIComponent(username.toLowerCase())}`;
}
