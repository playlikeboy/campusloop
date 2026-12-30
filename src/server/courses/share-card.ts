import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { type Course, courseEnrollments, courseLectureProgress, userProfiles } from "@/server/db/schema";
import { parseShareLecture, parseShareMilestone, verifiedShareText } from "@/lib/courses/learn-social";

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * Title for a progress share card
 * (/courses/<slug>?by=<username>&l=<n|all>&m=<25|50>), or null. Only rendered
 * when that member really did it: finished the lecture in `l`, enough lectures
 * for the milestone in `m`, or the whole course for "all". So a link cannot put
 * words in someone else's mouth. `lectureIds` is the curriculum in order.
 */
export async function shareCardTitle(
  course: Course,
  lectureIds: string[],
  search: Record<string, string | string[] | undefined>
): Promise<string | null> {
  const username = first(search.by)?.slice(0, 40);
  const lecture = parseShareLecture(first(search.l), course.lecturesCount);
  const milestone = parseShareMilestone(first(search.m));
  if (!username || !(lecture || milestone)) return null;
  const lectureId = typeof lecture === "number" ? (lectureIds[lecture - 1] ?? null) : null;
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
      lectureDone: sql<boolean>`EXISTS (
        SELECT 1 FROM ${courseLectureProgress}
        WHERE ${courseLectureProgress.profileId} = ${userProfiles.id}
          AND ${courseLectureProgress.lectureId} = ${lectureId}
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
  return verifiedShareText({
    name: row.displayName,
    courseTitle: course.title,
    lecturesCount: course.lecturesCount,
    doneCount: Number(row.done),
    courseComplete: Boolean(row.completedAt),
    lecture,
    lectureDone: row.lectureDone === true,
    milestone,
  });
}
