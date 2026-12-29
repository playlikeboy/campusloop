/**
 * Progress made in this tab, kept in memory. The browser keeps a visited
 * course page for a few minutes (staleTimes in next.config.ts), so going back
 * from the player would show "Join for free" again. The course page reads this
 * to show where the learner is now.
 */
export interface LiveProgress {
  /** Where "Continue" leads. */
  lectureId: string;
  doneCount: number;
}

const byCourse = new Map<string, LiveProgress>();

export function rememberLiveProgress(slug: string, progress: LiveProgress): void {
  byCourse.set(slug, progress);
}

export function readLiveProgress(slug: string): LiveProgress | null {
  return byCourse.get(slug) ?? null;
}
