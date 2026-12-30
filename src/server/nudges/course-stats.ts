import "server-only";

import { type SQL, sql } from "drizzle-orm";
import type { getDb } from "@/server/db";

type Db = ReturnType<typeof getDb>;

/** Where a member stopped: the next unfinished lecture of the course they touched last. */
export interface CourseResume {
  profileId: string;
  courseTitle: string | null;
  lectureNum: number;
  lectureTitle: string | null;
  /** Whole minutes; 0 when the length is unknown. */
  lectureMin: number;
  /** Whole days since they last touched it, which is also their last activity in any course. */
  idleDays: number;
  url: string;
}

const num = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

export function toCourseResume(row: Record<string, unknown>): CourseResume | null {
  const lectureNum = num(row.num);
  if (lectureNum < 1 || !row.profile_id || !row.slug || !row.lecture_id) return null;
  return {
    profileId: String(row.profile_id),
    courseTitle: (row.title as string | null) ?? null,
    lectureNum,
    lectureTitle: (row.lecture_title as string | null) ?? null,
    lectureMin: Math.round(num(row.duration_sec) / 60),
    idleDays: Math.max(0, Math.floor(num(row.idle_days))),
    url: `/learn/${encodeURIComponent(String(row.slug))}/${encodeURIComponent(String(row.lecture_id))}`,
  };
}

/**
 * Only the course touched last counts. If that one is finished or gone, an older
 * unfinished course must not get its reminders a second time.
 * `idList` is a parameterised `(id1, id2, ...)` list of profile ids.
 */
export async function loadCourseResume(db: Db, idList: SQL, now: Date): Promise<CourseResume[]> {
  const res = await db.execute(sql`
    select e.profile_id, c.title, c.slug,
      nx.id as lecture_id, nx.num, nx.title as lecture_title, nx.duration_sec,
      extract(epoch from (${now.toISOString()}::timestamptz - e.updated_at)) / 86400 as idle_days
    from (
      select distinct on (profile_id) profile_id, course_id, completed_at, updated_at
      from course_enrollments where profile_id in ${idList}
      order by profile_id, updated_at desc
    ) e
    join courses c on c.id = e.course_id and c.status = 'PUBLISHED'
    cross join lateral (
      select x.id, x.num, x.title, x.duration_sec from (
        select l.id, l.title, l.duration_sec,
          row_number() over (order by s.position, l.position, l.id)::int as num,
          exists (select 1 from course_lecture_progress lp
                  where lp.lecture_id = l.id and lp.profile_id = e.profile_id and lp.completed) as done
        from course_lectures l join course_sections s on s.id = l.section_id
        where l.course_id = e.course_id
      ) x where not x.done order by x.num limit 1
    ) nx
    where e.completed_at is null
  `);
  const rows = (res as unknown as { rows?: Record<string, unknown>[] }).rows ?? (res as unknown as Record<string, unknown>[]);
  return rows.map(toCourseResume).filter((r): r is CourseResume => r !== null);
}
