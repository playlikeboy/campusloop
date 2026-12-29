import { type StudyPlanDays, studyPlanTime } from "@/lib/nudges/study-plan";

/** When the lecture player asks "When do you study next?". Kept per browser; blocked storage means we do not ask. */

const KEY = "cl_study_next";
const DAY_MS = 86_400_000;
/** Closed without a choice: leave them alone for a few days. */
export const DISMISS_DAYS = 3;

export function shouldAskStudyDay(now = Date.now()): boolean {
  try {
    return now >= (Number(localStorage.getItem(KEY)) || 0);
  } catch {
    return false;
  }
}

/** Not again before `until` (the reminder's time, or a few days after a dismissal). */
export function holdStudyPrompt(until = Date.now() + DISMISS_DAYS * DAY_MS): void {
  try {
    localStorage.setItem(KEY, String(until));
  } catch {
    // Storage blocked: shouldAskStudyDay already says no.
  }
}

/** The question still open after a finished lecture. Kept in memory, because the next lecture is a new page. */
let open: { slug: string; lectureNumber: number } | null = null;

export function openStudyQuestion(slug: string, lectureNumber: number): void {
  open = { slug, lectureNumber };
}

/** The lecture number the open question is about, or null. */
export function studyQuestion(slug: string): number | null {
  return open?.slug === slug ? open.lectureNumber : null;
}

export function closeStudyQuestion(): void {
  open = null;
}

/** "Tomorrow", then the weekday of the reminder, then "In a week". */
export function studyDayLabel(days: StudyPlanDays, now = new Date()): string {
  if (days === 1) return "Tomorrow";
  if (days === 7) return "In a week";
  return studyPlanTime(now, days).at.toLocaleDateString("en-IN", { weekday: "long" });
}

/** "Thursday, around 9 pm", in the reader's own time zone. */
export function studyTimeLabel(at: Date): string {
  const day = at.toLocaleDateString("en-IN", { weekday: "long" });
  const time = at.toLocaleTimeString("en-IN", { hour: "numeric", minute: at.getMinutes() ? "2-digit" : undefined, hour12: true });
  return `${day}, around ${time}`;
}
