/**
 * "Which college are you at?" prompt on the home feed.
 *
 * Members without a real college (no institution, or still in the legacy
 * Campus Preview "viewer-hub" placeholder) get a card asking them to pick
 * one. Picking a college is not verification: verified status still needs a
 * college email or the GitHub Student Developer Pack.
 *
 * "Not in college yet" hides the card for 14 days, then it comes back.
 */

/** Slug of the placeholder institution aspirants land in (src/server/auth/viewer.ts). */
export const PLACEHOLDER_INSTITUTION_SLUG = "viewer-hub";

export const COLLEGE_PROMPT_DISMISS_KEY = "campusloop_college_prompt_dismissed_at";
export const COLLEGE_PROMPT_DISMISS_MS = 14 * 24 * 60 * 60 * 1000;

export interface CollegePromptSubject {
  institutionId?: string | null;
  institution?: { slug?: string | null } | null;
}

/** True when the member has no real college on their profile. */
export function needsCollegePrompt(profile: CollegePromptSubject | null | undefined): boolean {
  if (!profile) return false;
  if (!profile.institutionId) return true;
  if (profile.institutionId === PLACEHOLDER_INSTITUTION_SLUG) return true;
  return profile.institution?.slug === PLACEHOLDER_INSTITUTION_SLUG;
}

/**
 * True while a "Not in college yet" dismissal is still fresh. A missing,
 * unreadable or future timestamp counts as not dismissed.
 */
export function isCollegePromptDismissed(
  dismissedAt: string | number | null | undefined,
  now: number = Date.now()
): boolean {
  const at = typeof dismissedAt === "number" ? dismissedAt : Number(dismissedAt ?? 0);
  if (!Number.isFinite(at) || at <= 0 || at > now) return false;
  return now - at < COLLEGE_PROMPT_DISMISS_MS;
}

/** Reads the dismissal timestamp from localStorage. Blocked storage counts as not dismissed. */
export function readCollegePromptDismissed(now: number = Date.now()): boolean {
  try {
    return isCollegePromptDismissed(localStorage.getItem(COLLEGE_PROMPT_DISMISS_KEY), now);
  } catch {
    return false;
  }
}

/** Remembers "Not in college yet" for 14 days. Blocked storage hides it for this visit only. */
export function rememberCollegePromptDismissed(now: number = Date.now()): void {
  try {
    localStorage.setItem(COLLEGE_PROMPT_DISMISS_KEY, String(now));
  } catch {
    // Blocked storage: the caller's state still hides the card for this visit.
  }
}

/** Short display name: "Birla Institute of Technology, Mesra" stays whole, long lists are cut at the first comma. */
export function collegeDisplayName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length <= 48) return trimmed;
  return trimmed.split(",")[0]?.trim() || trimmed;
}

/**
 * Founding members: a college with only 1 or 2 real members (the student
 * included) gets the "founding member" card with progress to this many.
 */
export const FOUNDING_CAMPUS_GOAL = 5;
export const FOUNDING_PROMPT_DISMISS_KEY = "campusloop_founding_prompt_dismissed_at";

export function isFoundingCampus(realMembers: number): boolean {
  return Number.isInteger(realMembers) && realMembers >= 1 && realMembers <= 2;
}

/** "38 students from BIT Mesra are here". Null for zero or a bad count, so a fake or empty number never shows. */
export function studentsHereLabel(count: number | null | undefined, collegeName: string): string | null {
  if (typeof count !== "number" || !Number.isInteger(count) || count < 1) return null;
  const name = collegeDisplayName(collegeName);
  return count === 1 ? `1 student from ${name} is here` : `${count} students from ${name} are here`;
}

/** "2 of 5 classmates here, invite more to get your campus going". */
export function foundingProgressLabel(count: number): string {
  return `${Math.min(Math.max(0, count), FOUNDING_CAMPUS_GOAL)} of ${FOUNDING_CAMPUS_GOAL} classmates here, invite more to get your campus going`;
}

/** Same 14-day rule as the college prompt, under its own key. */
export function readFoundingPromptDismissed(now: number = Date.now()): boolean {
  try {
    return isCollegePromptDismissed(localStorage.getItem(FOUNDING_PROMPT_DISMISS_KEY), now);
  } catch {
    return false;
  }
}

export function rememberFoundingPromptDismissed(now: number = Date.now()): void {
  try {
    localStorage.setItem(FOUNDING_PROMPT_DISMISS_KEY, String(now));
  } catch {
    // Blocked storage: the card stays hidden for this visit only.
  }
}
