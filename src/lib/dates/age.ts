/**
 * Age rules for the parts of CampusLoop that are 18+ (Campus Match and Secret
 * Crush). `user_profiles.dob` is free text, "YYYY-MM-DD" when it is right, so
 * every reader goes through here instead of parsing the string itself.
 *
 * Dates are compared as UTC calendar days. Nobody's time zone is stored, and a
 * few hours around midnight on an 18th birthday is the most this can be off.
 *
 * Safe to import from client components.
 */

export type AgeStatus = "adult" | "minor" | "unknown";

export const ADULT_AGE = 18;
/** Older than this is a typing mistake, not a person. */
const OLDEST_PLAUSIBLE_AGE = 120;

/** The 403 codes of the age check, shared by the API and the screens. */
export const AGE_REQUIRED = "AGE_REQUIRED";
export const AGE_UNDER_18 = "AGE_UNDER_18";

/** Shown when `isBirthDateChangeAllowed` says no. */
export const BIRTH_DATE_LOCKED =
  "Your saved birth date says you are under 18, so it can't be changed here. If it is wrong, write to support@campusloop.space.";

type CalendarDay = { year: number; month: number; day: number };

/** The calendar day in a "YYYY-MM-DD" string, or null when no such day exists. */
function parseCalendarDay(value: string | null | undefined): CalendarDay | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  // Date.UTC rolls 30 February over to March, so a changed part means an impossible date.
  // setUTCFullYear keeps years below 100 as they are.
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  const isRealDay =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return isRealDay ? { year, month, day } : null;
}

function isoDay(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Full years since `dob` on `now`, or null when the date is missing, malformed,
 * impossible, in the future or too long ago. Someone born on 29 February has
 * their birthday on 1 March in a year without one.
 */
function ageInYears(dob: string | null | undefined, now: Date): number | null {
  const born = parseCalendarDay(dob);
  if (!born) return null;
  const month = now.getUTCMonth() + 1;
  const day = now.getUTCDate();
  const hadBirthdayThisYear = month > born.month || (month === born.month && day >= born.day);
  const age = now.getUTCFullYear() - born.year - (hadBirthdayThisYear ? 0 : 1);
  return age >= 0 && age <= OLDEST_PLAUSIBLE_AGE ? age : null;
}

/** Whether this birth date makes someone 18 or older on `now`. */
export function ageStatus(dob: string | null | undefined, now: Date = new Date()): AgeStatus {
  const age = ageInYears(dob, now);
  if (age === null) return "unknown";
  return age >= ADULT_AGE ? "adult" : "minor";
}

/**
 * The birth dates that count, as "YYYY-MM-DD" strings a query can compare
 * against: 18 or older means `tooOld < dob <= adultCutoff`, under 18 means
 * `adultCutoff < dob <= today`. ISO dates sort the same as text and as dates.
 */
export function birthDateBounds(now: Date = new Date()): { tooOld: string; adultCutoff: string; today: string } {
  const [year, month, day] = [now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate()];
  return {
    tooOld: isoDay(year - OLDEST_PLAUSIBLE_AGE - 1, month, day),
    adultCutoff: isoDay(year - ADULT_AGE, month, day),
    today: isoDay(year, month, day),
  };
}

/**
 * Whether a member may replace their saved birth date with `next`. Someone who
 * told us they are under 18 cannot make themselves older or clear the date,
 * because either would open the 18+ parts to them. Everyone else may correct
 * theirs freely.
 */
export function isBirthDateChangeAllowed(
  current: string | null | undefined,
  next: string | null | undefined,
  now: Date = new Date()
): boolean {
  if (ageStatus(current, now) !== "minor") return true;
  if (ageStatus(next, now) !== "minor") return false;
  return (next as string).trim() >= (current as string).trim();
}
