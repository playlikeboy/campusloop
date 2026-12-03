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

/** Slug of the placeholder institution aspirants land in (src/lib/viewer.ts). */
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
