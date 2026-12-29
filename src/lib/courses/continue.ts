interface LearningRow {
  course: { lecturesCount: number };
  completedAt: string | Date | null;
  completedLectures: number;
}

/** The course to offer first: the latest one touched that still has lectures left. Rows come newest first. */
export function nextToContinue<T extends LearningRow>(learning: readonly T[]): T | null {
  return (
    learning.find((l) => !l.completedAt && l.course.lecturesCount > 0 && l.completedLectures < l.course.lecturesCount) ?? null
  );
}
