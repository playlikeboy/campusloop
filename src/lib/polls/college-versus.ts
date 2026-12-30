import { isForeignCountry } from "@/lib/country";
import { clampText } from "@/lib/seo/describe";
import { getCollegeShortName } from "@/lib/utils";

/** A college picked for a "College vs college" poll. */
export interface VersusCollege {
  id: string;
  name: string;
  /** "Pune, Maharashtra": only used to tell apart two colleges with one name. */
  place?: string | null;
  countryCode?: string | null;
}

/** The two sides of the poll. A side is null until the writer picks it. */
export type VersusPair = readonly [VersusCollege | null, VersusCollege | null];

export const EMPTY_VERSUS: VersusPair = [null, null];

/** The poll option field takes 80 characters. */
const MAX_OPTION_CHARS = 80;

/**
 * The name voters see. The short name drops what follows the first comma, which
 * abroad can be the campus itself: "University of California, Berkeley".
 */
function versusName(college: VersusCollege): string {
  const namesACampus = isForeignCountry(college.countryCode) && /^University of /i.test(college.name);
  return namesACampus ? college.name.trim() : getCollegeShortName({ name: college.name }) || college.name.trim();
}

function same(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * The two poll options, or null until two different colleges are picked. Two
 * colleges can share a short name, and a poll needs two different options, so
 * those fall back to the full name and then to the name with its place.
 */
export function versusLabels([a, b]: VersusPair): [string, string] | null {
  if (!a || !b || a.id === b.id) return null;
  const forms: ((college: VersusCollege) => string)[] = [
    versusName,
    (college) => college.name,
    (college) => [college.name, college.place].filter(Boolean).join(", "),
  ];
  for (const form of forms) {
    const labels: [string, string] = [clampText(form(a), MAX_OPTION_CHARS), clampText(form(b), MAX_OPTION_CHARS)];
    if (!same(labels[0], labels[1])) return labels;
  }
  return null;
}
