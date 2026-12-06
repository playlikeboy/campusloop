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
}

/** Below this many active members the strip is hidden: one person is not a group. */
export const STRIP_MIN_COUNT = 2;
export const STRIP_AVATARS = 5;
export const STRIP_WINDOW_DAYS = 7;

/**
 * Builds the strip from the course-wide candidate list (newest activity first).
 * Returns null when it should not render. `showPeople` is false for signed-out
 * visitors: they see the count, never faces.
 */
export function buildLearningStrip({
  total,
  candidates,
  viewerId,
  viewerInstitutionId,
  showPeople = true,
}: {
  total: number;
  candidates: LearningCandidate[];
  viewerId?: string | null;
  viewerInstitutionId?: string | null;
  showPeople?: boolean;
}): LearningStrip | null {
  const count = Math.max(0, Math.floor(total));
  if (count < STRIP_MIN_COUNT) return null;
  if (!showPeople) return { count, people: [] };
  const others = candidates.filter((c) => c.id !== viewerId);
  const same = viewerInstitutionId ? others.filter((c) => c.institutionId === viewerInstitutionId) : [];
  const rest = others.filter((c) => !same.includes(c));
  const people = [...same, ...rest].slice(0, STRIP_AVATARS).map((c) => ({
    username: c.username,
    displayName: c.displayName,
    avatarUrl: c.avatarUrl,
    sameCollege: Boolean(viewerInstitutionId) && c.institutionId === viewerInstitutionId,
  }));
  return { count, people };
}

/** "12 members were here this week". Counts views too, so it does not claim they studied. */
export function learningStripText(count: number): string {
  return `${count.toLocaleString("en-IN")} members were here this week`;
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

/** Share line for a finished lecture or course. */
export function courseShareText({
  name,
  courseTitle,
  lectureNumber,
  courseComplete = false,
}: {
  name: string;
  courseTitle: string;
  lectureNumber?: number | null;
  courseComplete?: boolean;
}): string {
  const who = name.trim() || "I";
  if (courseComplete || !lectureNumber) return `${who} finished ${courseTitle} on CampusLoop`;
  return `${who} finished lecture ${lectureNumber} of ${courseTitle} on CampusLoop`;
}

/**
 * Link shared from the player. The course page reads `by` and `l` to render a
 * personal share card; the numbers are checked server-side before use.
 */
export function courseShareUrl(
  origin: string,
  courseSlug: string,
  { username, lectureNumber, courseComplete = false }: { username?: string | null; lectureNumber?: number | null; courseComplete?: boolean }
): string {
  const url = new URL(`/courses/${courseSlug}`, origin);
  if (username) {
    url.searchParams.set("by", username);
    if (courseComplete) url.searchParams.set("l", "all");
    else if (lectureNumber) url.searchParams.set("l", String(lectureNumber));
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
