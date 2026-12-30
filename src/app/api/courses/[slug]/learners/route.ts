import { NextResponse } from "next/server";
import { currentProfile, findPublishedCourse } from "@/server/courses/server";
import { buildLearningStrip } from "@/lib/courses/learn-social";
import { findStudyGroup, getActiveLearners, isStudyGroupMember } from "@/server/courses/learn-social-server";

export const dynamic = "force-dynamic";

/**
 * "Learning with you": real members active on this course in the last 7 days and
 * how many of them joined it in that time, plus the course study group. `strip` is null when fewer than 2 are active.
 * Signed-out visitors get the count only, never faces.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const course = await findPublishedCourse((await params).slug);
  if (!course) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  const [profile, learners, group] = await Promise.all([
    currentProfile(),
    getActiveLearners(course.id),
    findStudyGroup(course.slug).catch(() => null),
  ]);
  const strip = buildLearningStrip({
    total: learners.total,
    started: learners.started,
    candidates: learners.candidates,
    viewerId: profile?.id,
    viewerInstitutionId: profile?.institutionId,
    showPeople: Boolean(profile),
  });
  const joined = group && profile ? await isStudyGroupMember(group.id, profile.id).catch(() => false) : false;
  return NextResponse.json(
    { strip, group: group ? { ...group, joined } : null },
    { headers: { "Cache-Control": "private, max-age=60" } }
  );
}
