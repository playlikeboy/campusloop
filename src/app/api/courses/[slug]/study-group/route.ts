import { NextResponse } from "next/server";
import { findPublishedCourse, requireProfile } from "@/server/courses/server";
import { ensureStudyGroup } from "@/server/courses/learn-social-server";
import { requireCapability } from "@/server/auth/trust-server";

export const dynamic = "force-dynamic";

/**
 * Finds or makes the course's study group and returns its id and slug. The
 * client then joins through POST /api/communities/[id]/join, so points, streaks
 * and membership rules stay in one place.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const auth = await requireProfile();
  if (auth.error) return auth.error;
  const blocked = await requireCapability(auth.profile, "join_community");
  if (blocked) return blocked;
  const course = await findPublishedCourse((await params).slug);
  if (!course) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  try {
    const group = await ensureStudyGroup(course, auth.profile.id);
    return NextResponse.json({ group });
  } catch (error) {
    console.error("POST /api/courses/[slug]/study-group failed:", error);
    return NextResponse.json({ error: "Couldn't open the study group. Try again." }, { status: 500 });
  }
}
