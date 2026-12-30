import type { PublicStats } from "@/server/platform/public-stats";

export const LANDING_CONTAINER = "mx-auto w-full max-w-[var(--container-marketing)] px-[var(--gutter)]";

/** Text link on a story field. */
export const FIELD_LINK =
  "rounded-sm font-semibold text-story-field-fg underline underline-offset-4 decoration-2 outline-none focus-visible:ring-2 focus-visible:ring-story-field-fg";

/** Text link on a page surface. */
export const PAGE_LINK =
  "rounded-sm font-semibold text-brand-text underline underline-offset-4 decoration-2 outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function collegeCountHint({ directoryColleges, directoryCountries }: PublicStats): string | undefined {
  if (directoryColleges <= 0) return undefined;
  const colleges = directoryColleges.toLocaleString("en");
  return directoryCountries > 1
    ? `${colleges} colleges in ${directoryCountries} countries`
    : `${colleges} colleges listed so far`;
}
