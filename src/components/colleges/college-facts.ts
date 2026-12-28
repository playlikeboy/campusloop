/** Plain facts and FAQ text for a college page. Shared by the page UI and its JSON-LD. */

import { countryName, inPlace } from "@/lib/country";

export interface CollegeFactsInput {
  name: string;
  district?: string | null;
  state?: string | null;
  /** ISO alpha-2; colleges outside India show their country in the location. */
  countryCode?: string | null;
  country?: string | null;
  yearOfEstablishment?: number | null;
  nirfRank?: number | null;
  aisheCode?: string | null;
  locationType?: string | null;
  websiteHost?: string | null;
  emailDomains: string[];
  studentCount: number;
  postCount: number;
  noteCount: number;
}

/** "Pune, Maharashtra" for India; "Cambridge, Massachusetts, United States" elsewhere. */
function placeOf(c: CollegeFactsInput): string {
  const parts = [c.district, c.state];
  if (c.countryCode && c.countryCode !== "IN") parts.push(countryName(c.countryCode, c.country));
  return parts.filter(Boolean).join(", ");
}

/** Only real AISHE codes ("U-0306", "C-12345", "S-1234"), not import keys like "HIPO-…" or "WD-Q…". */
function realAisheCode(code: string | null | undefined): string | null {
  return code && /^[CSU]-\d/.test(code) ? code : null;
}

export function collegeShortName(name: string): string {
  return name.split(",")[0].trim();
}

export function collegeFacts(c: CollegeFactsInput): { label: string; value: string }[] {
  const place = placeOf(c);
  const aishe = realAisheCode(c.aisheCode);
  return [
    place ? { label: "Location", value: place } : null,
    c.yearOfEstablishment ? { label: "Established", value: String(c.yearOfEstablishment) } : null,
    c.nirfRank ? { label: "NIRF rank", value: `#${c.nirfRank}` } : null,
    c.locationType ? { label: "Campus type", value: c.locationType } : null,
    aishe ? { label: "AISHE code", value: aishe } : null,
    c.websiteHost ? { label: "Website", value: c.websiteHost } : null,
    c.emailDomains.length
      ? { label: "Student email", value: c.emailDomains.slice(0, 3).map((d) => `@${d}`).join(", ") }
      : null,
  ].filter((fact): fact is { label: string; value: string } => fact !== null);
}

export function collegeFaqs(c: CollegeFactsInput): { q: string; a: string }[] {
  const short = collegeShortName(c.name);
  const domain = c.emailDomains[0];
  const faqs = [
    {
      q: `How do I join the ${short} community on CampusLoop?`,
      a: domain
        ? `Sign up with any email and pick ${short} as your college. You can post, vote in polls, comment and chat with other ${short} students. Verify with your ${short} email ending in @${domain}, or the GitHub Student Developer Pack, to get the verified badge. Joining is free.`
        : `Sign up with any email and pick ${short} as your college. You can post, vote in polls, comment and chat with other ${short} students. Verify with your college email or the GitHub Student Developer Pack to get the verified badge. Joining is free.`,
    },
    {
      q: `Who can see posts from ${short}?`,
      a: `Anyone can read public posts. Members who joined ${short} can post, vote and comment, and verified students have a badge next to their name. Posts in private communities are only for their members. Anonymous posts never show the author's name.`,
    },
    {
      q: `Are there notes and previous year papers for ${short}?`,
      a:
        c.noteCount > 0
          ? `Yes. Students have shared ${c.noteCount} notes and past papers for ${short}. They are free to open and sorted by branch and semester.`
          : `Not yet. Any ${short} student can upload notes and past papers, and they stay free for everyone at the college.`,
    },
    {
      q: `I am not a ${short} student yet. Can I look around?`,
      a: `Yes. Sign up with a personal email and look around. You can read posts and study material. When you join, pick ${short} as your college, and verify when you get your college email.`,
    },
  ];
  return faqs;
}

/** One-paragraph summary used when a college has no written description. */
export function collegeSummary(c: CollegeFactsInput): string {
  const place = placeOf(c);
  const parts = [`${c.name} is a college${place ? ` in ${inPlace(place)}` : c.countryCode === "IN" ? " in India" : ""}`];
  if (c.yearOfEstablishment) parts.push(`established in ${c.yearOfEstablishment}`);
  let text = `${parts.join(", ")}.`;
  if (c.nirfRank) text += ` It is ranked #${c.nirfRank} in NIRF.`;
  text +=
    c.studentCount > 0
      ? ` ${c.studentCount} of its students are on CampusLoop, where they share posts, polls, notes and events.`
      : ` Its students can join CampusLoop for free to share posts, polls, notes and events.`;
  return text;
}

/**
 * A college page is offered to search engines only when it has something of its
 * own: a written description, students, posts, study material or a national
 * rank. The other pages stay
 * reachable and followable, but are not indexed and are left out of the sitemap.
 */
export const COLLEGE_INDEX_RULE = { minStudents: 5, minPosts: 3, minNotes: 3, minDescription: 200 } as const;

export function isCollegeIndexable(c: {
  studentCount: number;
  postCount: number;
  noteCount: number;
  nirfRank?: number | null;
  description?: string | null;
}): boolean {
  return (
    Boolean(c.nirfRank) ||
    (c.description?.trim().length ?? 0) >= COLLEGE_INDEX_RULE.minDescription ||
    c.studentCount >= COLLEGE_INDEX_RULE.minStudents ||
    c.postCount >= COLLEGE_INDEX_RULE.minPosts ||
    c.noteCount >= COLLEGE_INDEX_RULE.minNotes
  );
}

const cap = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`);

/**
 * The name to show in a search title. Keeps the campus after the first comma
 * ("Birla Institute of Technology, Mesra"): many colleges share a name across
 * campuses, and dropping it made BIT Mesra and BIT Patna read the same.
 * Longer address tails ("..., Sector 5, Noida") are left out.
 */
function collegeTitleName(name: string): { full: string; short: string; campus: string | null } {
  const [short = name, second] = name.split(",").map((part) => part.trim());
  const campus = second && second.length <= 24 ? second : null;
  return { full: campus ? `${short}, ${campus}` : short, short, campus };
}

/** Search title: name with campus plus what the page offers, kept inside the visible width. */
export function collegeMetaTitle(c: Pick<CollegeFactsInput, "name" | "district" | "state">): string {
  const { full, short, campus } = collegeTitleName(c.name);
  const place = c.district || c.state;
  // Skip the place when the campus already names it ("..., Mesra (Mesra)").
  const placeSuffix = place && place.toLowerCase() !== campus?.toLowerCase() ? ` (${place})` : "";
  // 47 characters, so the full title stays within 60 once " · CampusLoop" is added.
  const options = [
    `${full}${placeSuffix}: notes, PYQs and students`,
    `${full}: notes, PYQs and students`,
    `${full}: notes and PYQs`,
    `${full}${placeSuffix}`,
    full,
  ];
  const fit = options.find((t) => t.length <= 47);
  if (fit) return fit;
  // Too long even bare: shorten the name, never the campus.
  return campus ? `${cap(short, 47 - campus.length - 2)}, ${campus}` : cap(short, 47);
}

/** Search description built from real numbers; never claims content the page does not have. */
export function collegeMetaDescription(c: CollegeFactsInput): string {
  const place = placeOf(c);
  const lead = `${c.name}${place ? ` in ${place}` : ""}${c.yearOfEstablishment ? `, est. ${c.yearOfEstablishment}` : ""}.`;
  const has = [
    c.noteCount > 0 ? `${c.noteCount} free notes and PYQs` : null,
    c.postCount > 0 ? `${c.postCount} student posts` : null,
    c.nirfRank ? `NIRF #${c.nirfRank}` : null,
  ].filter(Boolean);
  const middle = has.length ? ` ${has.join(", ")}.` : " Student posts, notes and PYQs.";
  const domain = c.emailDomains[0];
  return cap(`${lead}${middle} Join with your ${domain ? `@${domain}` : "college"} email.`, 155);
}
