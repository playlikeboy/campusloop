import { CERTIFICATE_RULE, certificateNeeds, type RuleLecture } from "./certificate-rule";
import { courseProvider, formatDuration } from "@/lib/courses/format";

/**
 * The questions a student asks before starting a course, answered from the
 * course's own data. Pure: the course page shows these rows and puts the same
 * ones in its FAQPage JSON-LD. A row without real data is left out.
 *
 * Imported courses never had a teacher fill in a form. Their level was read from
 * the title and their requirements are a fixed text, so neither is passed on as
 * something the teacher said.
 */

export interface CourseFactsInput {
  source: string;
  provider?: string | null;
  instructorName: string;
  category: string;
  level: string;
  language: string;
  durationSec: number;
  requirements: string[];
  lectures: (RuleLecture & { isPreview: boolean })[];
}

export interface CourseFact {
  question: string;
  answer: string;
}

/** Filled in by the playlist importer (playlist-importer.ts), not written by the course creator. */
export const IMPORTER_REQUIREMENTS = new Set([
  "Curiosity to learn",
  "Basic computer access",
  "Enthusiasm to learn",
  "Basic understanding of the subject",
  "Foundational background in the subject",
  "Google account / access if restricted",
  "Drive video access enabled",
]);

/** Categories that are not a subject you can "learn". */
const NOT_A_SUBJECT = new Set(["General", "Exam Prep"]);

const LANGUAGE_CODES: Record<string, string> = {
  english: "en",
  hindi: "hi",
  bengali: "bn",
  gujarati: "gu",
  kannada: "kn",
  malayalam: "ml",
  marathi: "mr",
  punjabi: "pa",
  tamil: "ta",
  telugu: "te",
  urdu: "ur",
};

const isImported = (c: Pick<CourseFactsInput, "source">) => c.source === "CREATOR" || c.source === "UNIVERSITY";
const lectures = (n: number) => `${n.toLocaleString("en-IN")} lecture${n === 1 ? "" : "s"}`;
const about = (n: number, unit: string) => `about ${n} ${unit}${n === 1 ? "" : "s"}`;

/** The course builder never asks for a language, so for community courses the stored one is only a default. */
function knownLanguage(c: Pick<CourseFactsInput, "source" | "language">): string | null {
  return c.source === "COMMUNITY" ? null : c.language.trim() || null;
}

/** BCP 47 code for the Course JSON-LD, or undefined when the language is not known. */
export function courseLanguageCode(c: Pick<CourseFactsInput, "source" | "language">): string | undefined {
  return LANGUAGE_CODES[knownLanguage(c)?.toLowerCase() ?? ""];
}

/** "about 3 weeks": how long the videos last at one hour a day. */
export function studyPlan(durationSec: number): string {
  const days = Math.max(1, Math.ceil(durationSec / 3600));
  if (days < 14) return about(days, "day");
  if (days <= 84) return about(Math.round(days / 7), "week");
  return about(Math.round(days / 30), "month");
}

function whoFor(c: CourseFactsInput): string {
  const subject = NOT_A_SUBJECT.has(c.category) ? "this subject" : c.category;
  const guessed = isImported(c) ? ", going by the course title" : "";
  const check = "Watch the first lecture to see if it suits you.";
  if (c.level === "BEGINNER") return `Students who are new to ${subject}${guessed}. ${check}`;
  if (c.level === "INTERMEDIATE") return `Students with some experience who want to learn ${subject}${guessed}. ${check}`;
  if (c.level === "ADVANCED") return `Students who already know the basics of ${subject}${guessed}. ${check}`;
  return `Anyone who wants to learn ${subject}. No level is set for this course. ${check}`;
}

function knowFirst(c: CourseFactsInput): string | null {
  const own = c.source === "COMMUNITY" ? c.requirements.filter((r) => !IMPORTER_REQUIREMENTS.has(r)) : [];
  if (own.length > 0) return `The course creator asks for: ${own.map((r) => r.replace(/[.;\s]+$/, "")).join("; ")}.`;
  const none = isImported(c) ? "The teacher lists no requirements. " : "";
  if (c.level === "BEGINNER") return `${none}The course is marked as beginner level.`;
  if (c.level === "INTERMEDIATE") return `${none}The course is marked as intermediate, so some earlier study helps.`;
  if (c.level === "ADVANCED") return `${none}The course is marked as advanced, so learn the basics first.`;
  return null;
}

function certificate(c: CourseFactsInput): string {
  const total = c.lectures.length;
  const { playable, watched, waitSec } = certificateNeeds(c.lectures);
  const who = courseProvider(c);
  const parts = [
    "Yes, and it is free.",
    who ? `CampusLoop issues it, not ${who}.` : "CampusLoop issues it. It is not from a college or university.",
  ];
  const past = `past ${Math.round(CERTIFICATE_RULE.watchedShare * 100)}% of ${watched === 1 ? "its" : "their"} length`;
  const finish = total === 1 ? "Finish the lecture" : `Finish all ${lectures(total)}`;
  if (playable.length === 0) parts.push(`${finish} with a free account.`);
  else if (total === 1) parts.push(`${finish} with a free account, and watch it ${past}.`);
  else {
    const from = playable.length === total ? "them" : `the ${playable.length} videos that play on CampusLoop`;
    parts.push(`${finish} with a free account, and watch at least ${watched} of ${from} ${past}.`);
  }
  if (waitSec >= 60) parts.push(`You can get it ${formatDuration(waitSec)} after you join, at the earliest.`);
  return parts.join(" ");
}

/** The same rule as the player: a lecture opens without an account only when it is a free preview. */
function withoutAccount(c: CourseFactsInput): string {
  const total = c.lectures.length;
  const free = c.lectures.filter((l) => l.isPreview).length;
  if (free === 0) return "No. You can read the lecture list here, and watching needs a free account.";
  if (free === total) return total === 1 ? "Yes." : `Yes, all ${lectures(total)}. An account saves your progress.`;
  const leading = c.lectures.slice(0, free).every((l) => l.isPreview);
  const which = !leading ? `${free} of the ${lectures(total)}` : free === 1 ? "the first lecture" : `the first ${lectures(free)}`;
  const rest = total - free;
  return `Yes, ${which}. The other ${rest === 1 ? "one needs" : `${rest.toLocaleString("en-IN")} need`} a free account.`;
}

export function courseFacts(c: CourseFactsInput): CourseFact[] {
  const language = knownLanguage(c);
  const hasLectures = c.lectures.length > 0;
  const rows: [string, string | null][] = [
    ["Who is it for?", whoFor(c)],
    ["What should I know first?", knowFirst(c)],
    [
      "How long does it take?",
      c.durationSec > 0 && hasLectures
        ? `${formatDuration(c.durationSec)} of video in ${lectures(c.lectures.length)}. At 1 hour a day, that is ${studyPlan(c.durationSec)}.`
        : null,
    ],
    ["Which language is it in?", language && `The lectures are in ${language}.`],
    ["Is it free?", "Yes. CampusLoop charges nothing for the lectures or the certificate."],
    ["Do I get a certificate?", hasLectures ? certificate(c) : null],
    ["Can I watch without an account?", hasLectures ? withoutAccount(c) : null],
  ];
  return rows.flatMap(([question, answer]) => (answer ? [{ question, answer }] : []));
}
