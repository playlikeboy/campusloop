import type { CourseLecture } from "@/server/db/schema";
import type { ViewerCourseState } from "@/server/courses/server";

/**
 * The way into a course: where the buttons on the course page and in the
 * player lead. Everything is a plain link worked out on the server, so the
 * buttons work before any JavaScript has loaded.
 */

type LectureRef = Pick<CourseLecture, "id" | "isPreview">;

export interface CourseDoor {
  signedIn: boolean;
  enrolled: boolean;
  /** Main button. Guests go to a lecture they can watch right away when there is one. */
  primary: { href: string; label: string };
  /** Guests only, when the main button is a free lecture. */
  joinHref: string | null;
  /** How many lectures a guest can watch without an account. 0 for members. */
  freeLectures: number;
  doneCount: number;
  total: number;
}

export function lectureHref(slug: string, lectureId: string): string {
  return `/learn/${slug}/${lectureId}`;
}

/** Sign-up that lands on this path afterwards. */
export function joinHref(path: string): string {
  return `/sign-up?returnTo=${encodeURIComponent(path)}`;
}

export function courseDoor({
  slug,
  lectures,
  viewer,
  signedIn,
}: {
  slug: string;
  lectures: LectureRef[];
  viewer: Pick<ViewerCourseState, "enrolled" | "lastLectureId" | "completedIds">;
  signedIn: boolean;
}): CourseDoor {
  const first = lectures[0];
  const total = lectures.length;
  const done = new Set(viewer.completedIds);
  const doneCount = lectures.filter((l) => done.has(l.id)).length;
  const base = { signedIn, enrolled: viewer.enrolled, doneCount, total, freeLectures: 0, joinHref: null };
  if (!first) return { ...base, primary: { href: `/courses/${slug}`, label: "No lectures yet" } };

  if (signedIn) {
    // Opening a lecture enrols, so joining is the same link as starting.
    if (!viewer.enrolled) return { ...base, primary: { href: lectureHref(slug, first.id), label: "Join for free" } };
    const last = lectures.find((l) => l.id === viewer.lastLectureId);
    const resume = resumeLecture(lectures, done, last?.id) ?? first;
    return {
      ...base,
      primary: { href: lectureHref(slug, resume.id), label: doneCount > 0 || last ? "Continue" : "Start course" },
    };
  }

  const previewIndex = lectures.findIndex((l) => l.isPreview);
  if (previewIndex === -1) {
    return { ...base, primary: { href: joinHref(lectureHref(slug, first.id)), label: "Join for free" } };
  }
  return {
    ...base,
    primary: { href: lectureHref(slug, lectures[previewIndex].id), label: `Watch lecture ${previewIndex + 1}` },
    joinHref: joinHref(lectureHref(slug, first.id)),
    freeLectures: lectures.filter((l) => l.isPreview).length,
  };
}

/** Where to continue: the last opened lecture while it is unfinished, else the next unfinished one. */
export function resumeLecture<L extends { id: string }>(
  lectures: L[],
  done: ReadonlySet<string>,
  lastId?: string
): L | undefined {
  const last = lectures.find((l) => l.id === lastId);
  return last && !done.has(last.id) ? last : (nextUnwatched(lectures, done, last?.id) ?? last);
}

/** The first unfinished lecture after `afterId`, else the first unfinished one anywhere. */
function nextUnwatched<L extends { id: string }>(lectures: L[], done: ReadonlySet<string>, afterId?: string): L | undefined {
  const from = afterId ? lectures.findIndex((l) => l.id === afterId) + 1 : 0;
  return lectures.slice(from).find((l) => !done.has(l.id)) ?? lectures.find((l) => !done.has(l.id));
}

/**
 * For a guest watching a free lecture: the sign-up link for the next lecture
 * when that one needs an account, else null.
 */
export function guestGate(slug: string, next: LectureRef | undefined, signedIn: boolean): string | null {
  if (signedIn || !next || next.isPreview) return null;
  return joinHref(lectureHref(slug, next.id));
}
