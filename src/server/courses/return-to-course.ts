import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { courses } from "@/server/db/schema";
import { courseSlugFromReturnTo, isCourseReturnTo } from "@/lib/account/return-to";

export interface ReturnToCourse {
  /** The published course title, or null for /courses itself or an unknown slug. */
  title: string | null;
}

/**
 * The course a sign-up came from, looked up from its return path. Null when the
 * path is not a course page. Only published courses give a title.
 */
export async function getReturnToCourse(path: string | null | undefined): Promise<ReturnToCourse | null> {
  if (!isCourseReturnTo(path)) return null;
  const slug = courseSlugFromReturnTo(path);
  if (!slug) return { title: null };
  try {
    const [row] = await getDb()
      .select({ title: courses.title })
      .from(courses)
      .where(and(eq(courses.slug, slug), eq(courses.status, "PUBLISHED")))
      .limit(1);
    return { title: row?.title?.trim() || null };
  } catch {
    return { title: null };
  }
}
