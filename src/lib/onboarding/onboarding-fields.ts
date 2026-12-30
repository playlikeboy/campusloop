/**
 * Server-side bounds for the free-form onboarding fields. The form keeps to
 * these already; this is what stops a crafted request from storing a 1 MB bio,
 * a thousand interests or a birth date in the year 3000.
 */

export const ONBOARDING_LIMITS = {
  BIO_MAX: 300,
  COURSE_MAX: 80,
  BRANCH_MAX: 80,
  INTERESTS_MAX: 20,
  INTEREST_MAX_LENGTH: 40,
  YEAR_MIN: 1,
  YEAR_MAX: 6,
  MIN_AGE: 13,
  MAX_AGE: 100,
} as const;

export type OnboardingFields = {
  bio: string | null;
  course: string | null;
  branch: string | null;
  year: number | null;
  dob: string | null;
  interests: string[];
};

export type OnboardingFieldsResult =
  | { ok: true; value: OnboardingFields }
  | { ok: false; error: string; step: number };

function clampText(raw: unknown, max: number): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim().slice(0, max).trim();
  return text || null;
}

/** Parses the interests JSON: strings only, trimmed, de-duplicated, bounded in count and length. */
export function cleanInterests(raw: unknown): string[] {
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of parsed) {
    if (typeof item !== "string") continue;
    const tag = item.trim().slice(0, ONBOARDING_LIMITS.INTEREST_MAX_LENGTH).trim();
    if (!tag || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    out.push(tag);
    if (out.length >= ONBOARDING_LIMITS.INTERESTS_MAX) break;
  }
  return out;
}

/** A YYYY-MM-DD date that exists and gives an age within the allowed range on `now`. */
export function isValidDob(dob: string, now = new Date()): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return false;
  const latest = new Date(Date.UTC(now.getUTCFullYear() - ONBOARDING_LIMITS.MIN_AGE, now.getUTCMonth(), now.getUTCDate()));
  const earliest = new Date(Date.UTC(now.getUTCFullYear() - ONBOARDING_LIMITS.MAX_AGE, now.getUTCMonth(), now.getUTCDate()));
  return date <= latest && date >= earliest;
}

export function parseOnboardingFields(
  input: { bio?: unknown; course?: unknown; branch?: unknown; year?: unknown; dob?: unknown; interests?: unknown },
  now = new Date()
): OnboardingFieldsResult {
  let year: number | null = null;
  if (input.year !== null && input.year !== undefined && input.year !== "") {
    const n = Number(input.year);
    if (!Number.isInteger(n) || n < ONBOARDING_LIMITS.YEAR_MIN || n > ONBOARDING_LIMITS.YEAR_MAX) {
      return { ok: false, error: "Pick your year of study from the list.", step: 0 };
    }
    year = n;
  }

  const dob = clampText(input.dob, 32);
  if (dob && !isValidDob(dob, now)) {
    return { ok: false, error: "Check your date of birth.", step: 0 };
  }

  return {
    ok: true,
    value: {
      bio: clampText(input.bio, ONBOARDING_LIMITS.BIO_MAX),
      course: clampText(input.course, ONBOARDING_LIMITS.COURSE_MAX),
      branch: clampText(input.branch, ONBOARDING_LIMITS.BRANCH_MAX),
      year,
      dob,
      interests: cleanInterests(input.interests ?? "[]"),
    },
  };
}
