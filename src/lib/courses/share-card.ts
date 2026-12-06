import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { type Course, courseEnrollments, courseLectureProgress, userProfiles } from "@/db/schema";
import { courseShareText, parseShareLecture } from "./learn-social";

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * Title for a progress share card (/courses/<slug>?by=<username>&l=<n|all>), or
 * null. Only rendered when that member really is on the course: enrolled with at
 * least one finished lecture, or finished the course for "all". So a link cannot
 * put words in someone else's mouth.
 */
export async function shareCardTitle(
  course: Course,
  search: Record<string, string | string[] | undefined>
): Promise<string | null> {
  const username = first(search.by)?.slice(0, 40);
  const lecture = parseShareLecture(first(search.l), course.lecturesCount);
  if (!username || !lecture) return null;
  const db = getDb();
  const [row] = await db
    .select({
      displayName: userProfiles.displayName,
      completedAt: courseEnrollments.completedAt,
      done: sql<number>`(
        SELECT count(*)::int FROM ${courseLectureProgress}
        WHERE ${courseLectureProgress.profileId} = ${userProfiles.id}
          AND ${courseLectureProgress.courseId} = ${course.id}
          AND ${courseLectureProgress.completed} = true
      )`,
    })
    .from(userProfiles)
    .innerJoin(
      courseEnrollments,
      and(eq(courseEnrollments.profileId, userProfiles.id), eq(courseEnrollments.courseId, course.id))
    )
    .where(and(eq(userProfiles.username, username), eq(userProfiles.status, "ACTIVE")))
    .limit(1);
  if (!row) return null;
  if (lecture === "all") {
    return row.completedAt ? courseShareText({ name: row.displayName, courseTitle: course.title, courseComplete: true }) : null;
  }
  if (Number(row.done) < 1) return null;
  return courseShareText({ name: row.displayName, courseTitle: course.title, lectureNumber: lecture });
}
