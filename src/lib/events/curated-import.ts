/**
 * Pure helpers for scripts/events/import-curated.ts: validating researched
 * events, turning calendar dates into stored timestamps, and spotting
 * duplicates. No database access here, so it is unit-tested directly.
 */

export const CURATED_EVENT_TYPES = [
  "HACKATHON",
  "WORKSHOP",
  "CULTURAL",
  "SPORTS",
  "SEMINAR",
  "FEST",
  "MEETUP",
  "COMPETITION",
  "INTERNSHIP",
  "SCHOLARSHIP",
  "FELLOWSHIP",
  "GRANT",
  "JOB",
  "CONTEST",
] as const;
export const CURATED_MODES = ["OFFLINE", "ONLINE", "HYBRID"] as const;
export const CURATED_PARTICIPATION = ["SOLO", "TEAM", "BOTH"] as const;

export type CuratedEvent = {
  key: string;
  title: string;
  tagline?: string | null;
  description: string;
  eventType: (typeof CURATED_EVENT_TYPES)[number];
  mode: (typeof CURATED_MODES)[number];
  venue?: string | null;
  city?: string | null;
  state?: string | null;
  hostInstitutionName?: string | null;
  /** Resolved by hand after checking the institutions table; null = no host college. */
  institutionId?: string | null;
  clubName: string;
  startDate: string;
  endDate: string;
  registrationDeadline?: string | null;
  datesTentative?: boolean;
  registrationUrl?: string | null;
  sourceUrl: string;
  bannerUrl?: string | null;
  isPaid?: boolean;
  entryFee?: string | null;
  prizesDescription?: string | null;
  participationType?: (typeof CURATED_PARTICIPATION)[number];
  minTeamSize?: number | null;
  maxTeamSize?: number | null;
  evidence?: string;
  /** Existing event slug this record updates instead of inserting a new row. */
  updatesSlug?: string | null;
};

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

/**
 * A calendar date in India as the stored timestamp. Event timestamps are UTC
 * wall-clock values, so midnight IST is 18:30 UTC the day before (the same
 * convention as the existing seeded events). `endOfDay` gives 23:59:59 IST.
 */
export function istDate(ymd: string, endOfDay = false): Date {
  const m = YMD.exec(ymd.trim());
  if (!m) throw new Error(`Not a YYYY-MM-DD date: ${ymd}`);
  const [, y, mo, d] = m.map(Number) as unknown as [number, number, number, number];
  const utcMidnight = Date.UTC(y, mo - 1, d);
  const check = new Date(utcMidnight);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    throw new Error(`Invalid calendar date: ${ymd}`);
  }
  const istMidnightAsUtc = utcMidnight - IST_OFFSET_MS;
  return new Date(endOfDay ? istMidnightAsUtc + 24 * 60 * 60 * 1000 - 1000 : istMidnightAsUtc);
}

/** Title reduced for duplicate checks: lowercase, no years, no punctuation. */
export function titleKey(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’'‘`]/g, "")
    .replace(/\b(19|20)\d{2}\b/g, " ")
    .replace(/\b(\d{2})\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** https URL without hash, tracking params, www. or trailing slash; "" if not https. */
export function canonicalUrl(value: string | null | undefined): string {
  if (!value) return "";
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:") return "";
    url.hash = "";
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_.+|fbclid|gclid|ref|referrer|source|campaign)$/i.test(key)) url.searchParams.delete(key);
    }
    return url.toString().replace(/\/$/, "");
  } catch {
    return "";
  }
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Problems with a researched record; empty when it can be imported. */
export function validateCurated(ev: CuratedEvent): string[] {
  const errors: string[] = [];
  if (!SLUG.test(ev.key ?? "")) errors.push("key must be a kebab-case slug");
  if (!ev.title?.trim()) errors.push("title missing");
  if (!ev.clubName?.trim()) errors.push("clubName missing");
  if ((ev.description ?? "").trim().length < 120) errors.push("description under 120 chars");
  if (!CURATED_EVENT_TYPES.includes(ev.eventType)) errors.push(`bad eventType ${ev.eventType}`);
  if (!CURATED_MODES.includes(ev.mode)) errors.push(`bad mode ${ev.mode}`);
  if (ev.participationType && !CURATED_PARTICIPATION.includes(ev.participationType)) {
    errors.push(`bad participationType ${ev.participationType}`);
  }
  if (!canonicalUrl(ev.sourceUrl)) errors.push("sourceUrl must be https");
  if (ev.registrationUrl && !canonicalUrl(ev.registrationUrl)) errors.push("registrationUrl must be https");
  if (ev.bannerUrl && !canonicalUrl(ev.bannerUrl)) errors.push("bannerUrl must be https");
  try {
    const start = istDate(ev.startDate);
    const end = istDate(ev.endDate, true);
    if (end < start) errors.push("endDate before startDate");
    if (ev.registrationDeadline) {
      const deadline = istDate(ev.registrationDeadline, true);
      if (deadline > end) errors.push("registrationDeadline after endDate");
    }
  } catch (err) {
    errors.push((err as Error).message);
  }
  return errors;
}

export type ExistingEventRef = { id: string; slug: string; title: string; startDate: Date; sourceUrl?: string | null };

/**
 * An existing event that is the same real-world event as `ev`: same slug, or
 * the same title (ignoring years) starting within 120 days of it.
 */
export function findDuplicate(ev: CuratedEvent, existing: ExistingEventRef[]): ExistingEventRef | null {
  const bySlug = existing.find((e) => e.slug === ev.key || (ev.updatesSlug && e.slug === ev.updatesSlug));
  if (bySlug) return bySlug;
  const key = titleKey(ev.title);
  const start = istDate(ev.startDate).getTime();
  const windowMs = 120 * 24 * 60 * 60 * 1000;
  return (
    existing.find((e) => titleKey(e.title) === key && Math.abs(new Date(e.startDate).getTime() - start) <= windowMs) ??
    null
  );
}

/** Description shown on the page; tentative dates are said in plain words. */
export function finalDescription(ev: CuratedEvent): string {
  const body = ev.description.trim();
  if (!ev.datesTentative) return body;
  return `${body}\n\nDates are tentative: the organisers have not announced the final schedule for this edition yet. Check the official page before you plan travel.`;
}
