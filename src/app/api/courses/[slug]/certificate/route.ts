import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { courseCertificates } from "@/server/db/schema";
import { certificateStatus, findPublishedCourse, requireProfile } from "@/server/courses/server";
import { newId } from "@/server/courses/write";

export const dynamic = "force-dynamic";

/** Issue (or return) the certificate once the course was watched: see lib/courses/certificate-rule.ts. */
export async function POST(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const auth = await requireProfile();
  if (auth.error) return auth.error;
  const course = await findPublishedCourse((await params).slug);
  if (!course) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  const db = getDb();
  const existing = await db.query.courseCertificates.findFirst({
    where: and(eq(courseCertificates.courseId, course.id), eq(courseCertificates.profileId, auth.profile.id)),
  });
  if (existing) return NextResponse.json({ id: existing.id });
  const check = await certificateStatus(course.id, auth.profile.id);
  if (!check.ready) return NextResponse.json({ error: check.message }, { status: 400 });
  const id = newId("cert").replace("cert_", "CL-").toUpperCase();
  await db
    .insert(courseCertificates)
    .values({ id, courseId: course.id, profileId: auth.profile.id, recipientName: auth.profile.displayName, courseTitle: course.title })
    .onConflictDoNothing();
  const row = await db.query.courseCertificates.findFirst({
    where: and(eq(courseCertificates.courseId, course.id), eq(courseCertificates.profileId, auth.profile.id)),
  });
  return NextResponse.json({ id: row?.id ?? id }, { status: 201 });
}
