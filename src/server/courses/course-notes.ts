import "server-only";

import { and, desc, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { academicResources } from "@/server/db/schema";
import { stripEmptyParens } from "@/lib/academics/display";
import { IsolateCache } from "@/server/platform/isolate-cache";
import { type CourseTopic, courseTopic } from "./course-topics";

export interface TopicNote {
  id: string;
  title: string;
  resourceType: string;
}

export interface TopicNotes {
  topic: string;
  notes: TopicNote[];
}

const NOTES_SHOWN = 4;
/** Demo uploads whose file is a stand-in. The study material API marks the same ones. */
const PLACEHOLDER_FILE = "academic-sample[.]pdf|campusloop-demo|placeholder|sample[.]pdf";

// Keyed by subject, not by course: many courses share one.
const notesCache = new IsolateCache<TopicNote[]>(30 * 60_000, 100);

async function loadNotes(topic: CourseTopic): Promise<TopicNote[]> {
  const hit = notesCache.get(topic.name);
  if (hit) return hit;
  const r = academicResources;
  // Uses academic_resources_subject_name_trgm_idx.
  const rows = await getDb()
    .select({ id: r.id, title: r.title, resourceType: r.resourceType })
    .from(r)
    .where(
      and(
        sql`${r.subjectName} ~* ${`\\m${topic.subject}`}`,
        sql`concat_ws(' ', ${r.fileUrl}, ${r.driveUrl}, ${r.attachments}::text) !~* ${PLACEHOLDER_FILE}`
      )
    )
    .orderBy(
      desc(sql`${r.resourceType} = 'NOTES'`),
      desc(sql`${r.subjectName} ~* ${`^${topic.subject}`}`),
      desc(sql`${r.upvotesCount} + ${r.downloadsCount}`),
      desc(r.createdAt)
    )
    .limit(NOTES_SHOWN * 3);
  // Past papers are often uploaded twice under one title: keep the first.
  const seen = new Set<string>();
  const notes = rows
    .map((row) => ({ ...row, title: stripEmptyParens(row.title) }))
    .filter((row) => !seen.has(row.title) && seen.add(row.title))
    .slice(0, NOTES_SHOWN);
  notesCache.set(topic.name, notes);
  return notes;
}

/** Up to 4 study material pages on the subject of this course, or null when there is no real match. */
export async function notesForCourse(title: string): Promise<TopicNotes | null> {
  const topic = courseTopic(title);
  if (!topic) return null;
  try {
    const notes = await loadNotes(topic);
    return notes.length > 0 ? { topic: topic.name, notes } : null;
  } catch (error) {
    console.warn("[courses] study material for a course not loaded:", error);
    return null;
  }
}
