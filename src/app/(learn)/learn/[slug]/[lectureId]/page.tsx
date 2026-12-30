import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PlayerShell } from "@/features/courses/components/learn/player-shell";
import { guestView } from "@/server/courses/guest-view";
import {
  canEditCourse,
  currentProfile,
  ensureEnrollment,
  getCourseDetail,
  getViewerState,
  trackCourseInterest,
} from "@/server/courses/server";
import { privateMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string; lectureId: string }>; searchParams: Promise<{ t?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, lectureId } = await params;
  const d = await getCourseDetail(slug);
  const l = d?.lectures.find((x) => x.id === lectureId);
  if (!l || !d) return privateMetadata("Lecture");
  const title = `${l.title} · ${d.course.title}`;
  return privateMetadata(title.length > 60 ? `${title.slice(0, 57).trimEnd()}...` : title);
}

export default async function LecturePage({ params, searchParams }: Props) {
  const { slug, lectureId } = await params;
  const { t } = await searchParams;
  const d = await getCourseDetail(slug);
  if (!d) notFound();
  const profile = await currentProfile();
  const editor = canEditCourse(d.course, profile);
  if (d.course.status !== "PUBLISHED" && !editor) notFound();
  const lecture = d.lectures.find((l) => l.id === lectureId);
  if (!lecture) notFound();

  // Free previews are open to everyone; everything else needs an account.
  if (!profile && !lecture.isPreview)
    redirect(`/sign-up?returnTo=${encodeURIComponent(`/learn/${slug}/${lectureId}`)}`);
  // Courses are free, so opening a lecture enrols you.
  if (profile && d.course.status === "PUBLISHED" && (await ensureEnrollment(d.course.id, profile.id)))
    await trackCourseInterest(profile.id, d.course, "COURSE_ENROLL");

  const viewer = await getViewerState(d.course.id, profile?.id);
  const startAt = Math.max(0, Number(t) || 0);
  return (
    <PlayerShell
      data={{ ...(profile ? d : guestView(d)), viewer, canEdit: editor }}
      lectureId={lecture.id}
      startAt={startAt}
      signedIn={Boolean(profile)}
    />
  );
}
