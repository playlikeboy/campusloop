/**
 * Pure rules for making Learn social: the "Learning with you" strip, the Q&A
 * answer notification and the progress share text. No DB access here, so the
 * rules are unit-tested in learn-social.test.ts.
 */

/** Members who studied a course recently, as returned by the cached query. */
export interface LearningCandidate {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  institutionId: string;
}

export interface LearningPeer {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  sameCollege: boolean;
}

export interface LearningStrip {
  /** Real members active on the course in the window, the viewer included. */
  count: number;
  /** Up to {@link STRIP_AVATARS}, never the viewer, same college first. */
  people: LearningPeer[];
  /** How many of them joined the course in the window. 0 below {@link STARTED_MIN_COUNT}. */
  started: number;
}

/** Below this many active members the strip is hidden: one person is not a group. */
export const STRIP_MIN_COUNT = 2;
/** Below this many new learners the "started this week" part is hidden. */
export const STARTED_MIN_COUNT = 3;
export const STRIP_AVATARS = 5;
export const STRIP_WINDOW_DAYS = 7;

/**
 * Builds the strip from the course-wide candidate list (newest activity first).
 * Returns null when it should not render. `showPeople` is false for signed-out
 * visitors: they see the count, never faces.
 */
export function buildLearningStrip({
  total,
  started: startedTotal = 0,
  candidates,
  viewerId,
  viewerInstitutionId,
  showPeople = true,
}: {
  total: number;
  started?: number;
  candidates: LearningCandidate[];
  viewerId?: string | null;
  viewerInstitutionId?: string | null;
  showPeople?: boolean;
}): LearningStrip | null {
  const count = Math.max(0, Math.floor(total));
  if (count < STRIP_MIN_COUNT) return null;
  const started = startedTotal >= STARTED_MIN_COUNT ? Math.min(count, Math.floor(startedTotal)) : 0;
  if (!showPeople) return { count, people: [], started };
  const others = candidates.filter((c) => c.id !== viewerId);
  const same = viewerInstitutionId ? others.filter((c) => c.institutionId === viewerInstitutionId) : [];
  const rest = others.filter((c) => !same.includes(c));
  const people = [...same, ...rest].slice(0, STRIP_AVATARS).map((c) => ({
    username: c.username,
    displayName: c.displayName,
    avatarUrl: c.avatarUrl,
    sameCollege: Boolean(viewerInstitutionId) && c.institutionId === viewerInstitutionId,
  }));
  return { count, people, started };
}

/**
 * "12 members were here this week, and 5 of them started the course". The first
 * number counts views too, so it does not claim they studied.
 */
export function learningStripText({ count, started }: Pick<LearningStrip, "count" | "started">): string {
  const n = (value: number) => value.toLocaleString("en-IN");
  if (started >= count) return `${n(started)} students started this course this week`;
  const here = `${n(count)} members were here this week`;
  return started > 0 ? `${here}, and ${n(started)} of them started the course` : here;
}

/** Deterministic slug of a course's study group community. */
export function studyGroupSlug(courseSlug: string): string {
  return `course-group-${courseSlug}`.slice(0, 100);
}

export function studyGroupName(courseTitle: string): string {
  const base = courseTitle.replace(/\s+/g, " ").trim().slice(0, 60);
  return `${base} study group`;
}

/** In-app path a Q&A notification opens: the lecture when known, else the course. */
export function courseQuestionPath(courseSlug: string, lectureId: string | null | undefined): string {
  return lectureId ? `/learn/${courseSlug}/${lectureId}` : `/courses/${courseSlug}`;
}

/**
 * The notification a new answer sends, or null when nobody should hear about it
 * (answering your own question). Blocks and mutes are checked by
 * createNotification itself.
 */
export function courseAnswerNotification({
  question,
  answererId,
  courseSlug,
  answerText,
}: {
  question: { profileId: string; lectureId: string | null };
  answererId: string;
  courseSlug: string;
  answerText: string;
}) {
  if (!question.profileId || question.profileId === answererId) return null;
  return {
    userId: question.profileId,
    actorId: answererId,
    type: "COURSE_ANSWER" as const,
    referenceId: courseQuestionPath(courseSlug, question.lectureId),
    previewText: answerText,
  };
}

/** Points on the way worth sharing, in percent. The end of the course has its own `courseComplete`. */
export type CourseMilestone = 25 | 50;

const MILESTONE_TEXT: Record<CourseMilestone, string> = {
  25: "a quarter of the way through",
  50: "halfway through",
};

/** "You are halfway through." */
export function milestoneMessage(milestone: CourseMilestone): string {
  return `You are ${MILESTONE_TEXT[milestone]}.`;
}

function hasReached(milestone: CourseMilestone, doneCount: number, total: number): boolean {
  return total > 0 && doneCount * 100 >= milestone * total;
}

/** The milestone the last finished lecture took the member past, or null. `doneCount` includes that lecture. */
export function crossedMilestone(doneCount: number, total: number): CourseMilestone | null {
  const crossed = (m: CourseMilestone) => hasReached(m, doneCount, total) && !hasReached(m, doneCount - 1, total);
  return ([50, 25] as const).find(crossed) ?? null;
}

/** Share line for a finished lecture, a milestone or the whole course. */
export function courseShareText({
  name,
  courseTitle,
  lectureNumber,
  milestone,
  courseComplete = false,
}: {
  name: string;
  courseTitle: string;
  lectureNumber?: number | null;
  milestone?: CourseMilestone | null;
  courseComplete?: boolean;
}): string {
  const who = name.trim() || "I";
  if (!courseComplete && milestone) {
    return `${who} ${who === "I" ? "am" : "is"} ${MILESTONE_TEXT[milestone]} ${courseTitle} on CampusLoop`;
  }
  if (courseComplete || !lectureNumber) return `${who} finished ${courseTitle} on CampusLoop`;
  return `${who} finished lecture ${lectureNumber} of ${courseTitle} on CampusLoop`;
}

/**
 * Link shared from the player. The course page reads `by`, `l` and `m` to render
 * a personal share card; the numbers are checked server-side before use.
 */
export function courseShareUrl(
  origin: string,
  courseSlug: string,
  {
    username,
    lectureNumber,
    milestone,
    courseComplete = false,
  }: {
    username?: string | null;
    lectureNumber?: number | null;
    milestone?: CourseMilestone | null;
    courseComplete?: boolean;
  }
): string {
  const url = new URL(`/courses/${courseSlug}`, origin);
  if (username) {
    url.searchParams.set("by", username);
    if (courseComplete) url.searchParams.set("l", "all");
    else if (lectureNumber) url.searchParams.set("l", String(lectureNumber));
    if (milestone && !courseComplete) url.searchParams.set("m", String(milestone));
  }
  return url.toString();
}

/** Parses the `l` share param: "all" for the whole course, else a lecture number in range. */
export function parseShareLecture(raw: string | null | undefined, lecturesCount: number): number | "all" | null {
  if (!raw) return null;
  if (raw === "all") return "all";
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > lecturesCount) return null;
  return n;
}

/** Parses the `m` share param: a milestone, or null for anything else. */
export function parseShareMilestone(raw: string | null | undefined): CourseMilestone | null {
  if (raw === "25") return 25;
  return raw === "50" ? 50 : null;
}

/**
 * What a share link may say about a member, given their real progress. A
 * milestone they have not reached falls back to the lecture in the same link.
 */
export function verifiedShareText({
  name,
  courseTitle,
  lecturesCount,
  doneCount,
  courseComplete,
  lecture,
  lectureDone,
  milestone,
}: {
  name: string;
  courseTitle: string;
  lecturesCount: number;
  doneCount: number;
  courseComplete: boolean;
  lecture: number | "all" | null;
  /** Whether they finished the lecture named in `lecture`. */
  lectureDone: boolean;
  milestone: CourseMilestone | null;
}): string | null {
  if (lecture === "all") return courseComplete ? courseShareText({ name, courseTitle, courseComplete }) : null;
  if (milestone && hasReached(milestone, doneCount, lecturesCount)) return courseShareText({ name, courseTitle, milestone });
  return lecture && lectureDone ? courseShareText({ name, courseTitle, lectureNumber: lecture }) : null;
}
