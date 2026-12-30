import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { communities, communityMembers, type Course, userProfiles } from "@/server/db/schema";
import { IsolateCache } from "@/server/platform/isolate-cache";
import { type LearningCandidate, STRIP_WINDOW_DAYS, studyGroupName, studyGroupSlug } from "@/lib/courses/learn-social";

/** Candidates kept per course; the strip picks 5 from these per viewer. */
const CANDIDATE_LIMIT = 40;

type ActiveLearners = { total: number; started: number; candidates: LearningCandidate[] };

// The same course page is opened by many members; 5 minutes is fresh enough for "this week".
const learnersCache = new IsolateCache<ActiveLearners>(5 * 60_000, 500);

/**
 * Real members active on a course in the last 7 days: enrolment rows touched by a
 * progress save (course_enrollments_unique leads with course_id) plus signed-in
 * course page views (user_behavior_events_target_id_type_idx), and how many of
 * them joined it in that time. Seeded and AI accounts and suspended or banned
 * members never count. One query, cached per course.
 */
export async function getActiveLearners(courseId: string): Promise<ActiveLearners> {
  const hit = learnersCache.get(courseId);
  if (hit) return hit;
  const since = new Date(Date.now() - STRIP_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  try {
    const result = await getDb().execute(sql`
      WITH active AS (
        SELECT profile_id AS pid, updated_at AS at, created_at >= ${since} AS started
        FROM course_enrollments
        WHERE course_id = ${courseId} AND updated_at >= ${since}
        UNION ALL
        SELECT user_id AS pid, created_at AS at, false AS started
        FROM user_behavior_events
        WHERE target_id = ${courseId} AND event_type = 'COURSE_VIEW' AND created_at >= ${since}
      ),
      people AS (
        SELECT a.pid, max(a.at) AS at, bool_or(a.started) AS started
        FROM active a
        JOIN user_profiles p ON p.id = a.pid
        WHERE p.is_seeded = false AND p.is_ai = false AND p.status = 'ACTIVE'
        GROUP BY a.pid
      )
      SELECT p.id, p.username, p.display_name, p.avatar_url, p.institution_id,
             (SELECT count(*) FROM people)::int AS total,
             (SELECT count(*) FROM people WHERE started)::int AS started
      FROM people
      JOIN user_profiles p ON p.id = people.pid
      ORDER BY people.at DESC
      LIMIT ${CANDIDATE_LIMIT}
    `);
    const rows = (result.rows ?? []) as Array<{
      id: string;
      username: string;
      display_name: string;
      avatar_url: string | null;
      institution_id: string;
      total: number;
      started: number;
    }>;
    const value: ActiveLearners = {
      total: Number(rows[0]?.total ?? 0),
      started: Number(rows[0]?.started ?? 0),
      candidates: rows.map((r) => ({
        id: r.id,
        username: r.username,
        displayName: r.display_name,
        avatarUrl: r.avatar_url,
        institutionId: r.institution_id,
      })),
    };
    learnersCache.set(courseId, value);
    return value;
  } catch (error) {
    console.warn("[learn-social] active learners query failed:", error);
    return { total: 0, started: 0, candidates: [] };
  }
}

type StudyGroup = { id: string; slug: string };
const groupCache = new IsolateCache<StudyGroup | null>(10 * 60_000, 500);

/** The course's study group community, if one was made. */
export async function findStudyGroup(courseSlug: string, { fresh = false } = {}): Promise<StudyGroup | null> {
  const slug = studyGroupSlug(courseSlug);
  const hit = fresh ? undefined : groupCache.get(slug);
  if (hit !== undefined) return hit;
  const row = await getDb().query.communities.findFirst({
    where: eq(communities.slug, slug),
    columns: { id: true, slug: true },
  });
  const value = row ? { id: row.id, slug: row.slug ?? slug } : null;
  // Misses are cached too, so courses without a group cost no query per view.
  // A stale miss is harmless: joining always re-reads (ensureStudyGroup).
  groupCache.set(slug, value);
  return value;
}

export async function isStudyGroupMember(groupId: string, profileId: string): Promise<boolean> {
  const row = await getDb().query.communityMembers.findFirst({
    where: and(eq(communityMembers.communityId, groupId), eq(communityMembers.userId, profileId)),
    columns: { status: true },
  });
  return row?.status === "ACTIVE";
}

/** @campusloop owns course groups when it exists, so no student is stuck as admin of one. */
async function groupOwnerId(course: Course, fallbackProfileId: string): Promise<string> {
  const username = (process.env.OFFICIAL_ACCOUNT_USERNAME || "campusloop").toLowerCase();
  const official = await getDb().query.userProfiles.findFirst({
    where: eq(userProfiles.username, username),
    columns: { id: true },
  });
  return official?.id ?? course.creatorId ?? fallbackProfileId;
}

/**
 * Finds or makes the one study group for a course. Unlisted, so a group per
 * course does not flood the community directory; members reach it from the course.
 * Joining goes through the normal POST /api/communities/[id]/join route.
 */
export async function ensureStudyGroup(course: Course, requesterId: string): Promise<StudyGroup> {
  // Fresh read: a cached id could point at a group an admin has since removed.
  const existing = await findStudyGroup(course.slug, { fresh: true });
  if (existing) return existing;
  const db = getDb();
  const slug = studyGroupSlug(course.slug);
  const ownerId = await groupOwnerId(course, requesterId);
  const values = {
    slug,
    description: `Ask questions, share notes and keep each other going on ${course.title}.`,
    privacy: "UNLISTED",
    category: "General",
    allowAnonymousPosts: false,
    creatorId: ownerId,
    inviteCode: `join_${Math.random().toString(36).slice(2, 10)}`,
  };
  // Names are unique across communities: fall back to a slug-qualified name on a clash.
  for (const name of [studyGroupName(course.title), `${studyGroupName(course.title)} (${course.slug})`]) {
    const [row] = await db
      .insert(communities)
      .values({ ...values, name })
      .onConflictDoNothing()
      .returning({ id: communities.id, slug: communities.slug });
    if (row) {
      await db
        .insert(communityMembers)
        .values({ communityId: row.id, userId: ownerId, role: "ADMIN", status: "ACTIVE" })
        .onConflictDoNothing();
      const group = { id: row.id, slug: row.slug ?? slug };
      groupCache.set(slug, group);
      return group;
    }
    // A concurrent request may have just made it.
    const raced = await findStudyGroup(course.slug, { fresh: true });
    if (raced) return raced;
  }
  throw new Error("Could not create the study group");
}
