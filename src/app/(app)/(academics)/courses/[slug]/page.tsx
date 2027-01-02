import { Check, Globe, Scale, Signal } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MarkdownContent } from "@/features/articles/components/markdown-content";
import { BeforeYouStart } from "@/features/courses/components/before-you-start";
import { CourseCurriculum } from "@/features/courses/components/course-curriculum";
import { CourseListingStatus } from "@/features/courses/components/course-listing-status";
import { CourseNotes } from "@/features/courses/components/course-notes";
import { CourseReviews } from "@/features/courses/components/course-reviews";
import { CourseViewBeacon } from "@/features/courses/components/course-view-beacon";
import { EnrollPanel } from "@/features/courses/components/enroll-panel";
import { LearningWithYou } from "@/features/courses/components/learning-with-you";
import { lectureCount } from "@/features/courses/lib/lecture-kind";
import { RatingStars } from "@/features/courses/components/rating-stars";
import { BoardPage } from "@/features/shell/components/board-page";
import { categorySlug } from "@/lib/courses/catalog-params";
import { courseFacts } from "@/server/courses/course-facts";
import { courseFaqJsonLd, courseJsonLd } from "@/server/courses/course-json-ld";
import { notesForCourse } from "@/server/courses/course-notes";
import { courseDoor } from "@/lib/courses/door";
import { attributionNote, formatDuration, LEVEL_LABEL } from "@/lib/courses/format";
import { shareCardTitle } from "@/server/courses/share-card";
import { canEditCourse, currentProfile, getCourseDetail, getViewerState } from "@/server/courses/server";
import { breadcrumbJsonLd, buildMetadata, ogImageUrl } from "@/lib/seo";
import { fitDescription, fitTitle, TITLE_MAX } from "@/lib/seo/describe";
import { serializeJsonLd } from "@/lib/seo/json-ld";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params;
  const d = await getCourseDetail(slug);
  if (!d) return {};
  const c = d.course;
  if (c.status !== "PUBLISHED") {
    return {
      title: `${c.title} (Draft)`,
      robots: { index: false, follow: false },
    };
  }
  const provider = c.source === "CS50" ? "Harvard CS50" : c.provider;
  // A progress share (?by=<username>&l=<n|all>&m=<25|50>) gets its own card; checked against real progress.
  const lectureIds = d.lectures.map((l) => l.id);
  const shared = await shareCardTitle(c, lectureIds, (await searchParams) ?? {}).catch(() => null);
  const thumbnail = c.thumbnailUrl?.startsWith("https://") ? c.thumbnailUrl : undefined;
  return buildMetadata({
    title: `${c.title}: free course`.length <= TITLE_MAX ? `${c.title}: free course` : fitTitle(c.title),
    description: fitDescription(c.subtitle || c.description, [
      provider && `Free video course by ${provider}`,
      c.durationSec > 3600 && `About ${Math.round(c.durationSec / 3600)} hours of lectures`,
      "Track lectures and take notes on CampusLoop",
    ]),
    path: `/courses/${c.slug}`,
    image: shared ? ogImageUrl(shared, "Learning on CampusLoop") : thumbnail,
    keywords: [...c.tags, c.category, "free course", "certificate"],
    // Unlisted community courses are shareable by link but stay out of search until promoted.
    robots: c.listed ? { index: true, follow: true } : { index: false, follow: true },
  });
}

export default async function CourseLandingPage({ params }: Props) {
  const { slug } = await params;
  const d = await getCourseDetail(slug);
  const profile = await currentProfile();
  if (!d || (d.course.status !== "PUBLISHED" && !canEditCourse(d.course, profile))) notFound();
  const { course: c, sections } = d;
  const [viewer, notes] = await Promise.all([getViewerState(c.id, profile?.id), notesForCourse(c.title)]);
  const provider = c.source === "CS50" ? "Harvard CS50" : c.provider;
  const signedIn = Boolean(profile);
  const canEdit = canEditCourse(c, profile);
  const panel = {
    slug: c.slug,
    title: c.title,
    door: courseDoor({ slug: c.slug, lectures: d.lectures, viewer, signedIn }),
    durationSec: c.durationSec,
    lecturesCount: c.lecturesCount,
    wishlisted: viewer.wishlisted,
    cover: c.thumbnailUrl,
    editHref: canEdit && c.source === "COMMUNITY" ? `/courses/${c.slug}/edit` : null,
  };

  const facts = courseFacts({ ...c, lectures: d.lectures });
  const faqJsonLd = courseFaqJsonLd(c, facts);

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(courseJsonLd(c)) }} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd({
            "@context": "https://schema.org",
            ...breadcrumbJsonLd([
              { name: "Courses", path: "/courses" },
              { name: c.category, path: `/courses/category/${categorySlug(c.category)}` },
              { name: c.title, path: `/courses/${c.slug}` },
            ]),
          }),
        }}
      />
      {faqJsonLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }} />
      )}
      {c.status === "PUBLISHED" && <CourseViewBeacon slug={c.slug} signedIn={signedIn} />}
      <BoardPage
        title={c.title}
        description={c.subtitle || undefined}
        back={{ href: "/courses", label: "Back to all courses" }}
        className="max-w-5xl"
      >
        <div className="grid gap-2 sm:gap-3 lg:grid-cols-[1fr_340px]">
          <div className="min-w-0 board-stack">
            <section aria-label="About this course" className="board-sheet space-y-2 px-4 py-3 text-sm sm:px-5">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-fg-muted">
                <Link
                  href={`/courses/category/${categorySlug(c.category)}`}
                  className="inline-flex min-h-11 items-center font-semibold text-brand-text hover:underline"
                >
                  {c.category}
                </Link>
                {c.ratingCount > 0 && <RatingStars value={c.ratingAvg} count={c.ratingCount} />}
                <span>{c.enrollCount.toLocaleString("en-IN")} {c.enrollCount === 1 ? "learner" : "learners"}</span>
                <span className="inline-flex items-center gap-1">
                  <Signal className="size-4" aria-hidden />
                  {LEVEL_LABEL[c.level]}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Globe className="size-4" aria-hidden />
                  {c.language}
                </span>
              </div>
              <p className="text-fg">
                Created by <span className="font-semibold">{d.creator?.displayName ?? c.instructorName}</span>
                {c.sourceUrl && c.source !== "COMMUNITY" && (
                  <>
                    {". "}
                    <a
                      href={c.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-brand-text hover:underline"
                    >
                      {c.source === "CS50" ? "Course site" : "Original playlist"}
                    </a>
                  </>
                )}
              </p>
            </section>

            <div className="lg:hidden">
              <EnrollPanel {...panel} stickyBar />
            </div>

            <BeforeYouStart facts={facts} />

            {canEdit && <CourseListingStatus course={c} />}
            {c.status === "PUBLISHED" && <LearningWithYou slug={c.slug} />}

            {c.outcomes.length > 0 && (
              <section className="board-sheet p-4 sm:p-5">
                <h2 className="text-lg text-fg">What you'll learn</h2>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {c.outcomes.map((o) => (
                    <li key={o} className="flex gap-2 text-sm text-fg">
                      <Check className="mt-0.5 size-4 shrink-0 text-brand-text" aria-hidden />
                      {o}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <CourseCurriculum
              slug={c.slug}
              sections={sections.map((s) => ({
                id: s.id,
                title: s.title,
                lectures: s.lectures.map(({ id, title, kind, isPreview, durationSec }) => ({
                  id,
                  title,
                  kind,
                  isPreview,
                  durationSec,
                })),
              }))}
              completedIds={viewer.completedIds}
              enrolled={viewer.enrolled}
              summary={`${sections.length} section${sections.length === 1 ? "" : "s"}, ${lectureCount(c.lecturesCount)}, ${formatDuration(c.durationSec)}`}
            />

            {notes && <CourseNotes {...notes} />}

            {c.description && (
              <section className="board-sheet p-4 sm:p-5">
                <h2 className="text-lg text-fg">Description</h2>
                <div className="mt-2">
                  <MarkdownContent content={c.description} />
                </div>
              </section>
            )}

            <section className="board-sheet p-4 sm:p-5">
              <h2 className="text-lg text-fg">Instructor</h2>
              <p className="mt-2 font-semibold text-fg">{c.instructorName}</p>
              {c.instructorBio && (
                <p className="mt-1 text-sm leading-relaxed text-fg-muted">{c.instructorBio}</p>
              )}
              {attributionNote(c) && (
                <p className="mt-3 flex gap-2 rounded-md bg-surface-muted p-3 text-xs leading-relaxed text-fg-muted">
                  <Scale className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    {attributionNote(c)}
                    {c.source === "CS50" ? " Notes, slides and problem sets are on " : " "}
                    {c.sourceUrl && (
                      <a
                        href={c.sourceUrl}
                        className="font-semibold text-fg underline"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {c.source === "CS50" ? "the course site" : "Watch the original playlist"}
                      </a>
                    )}
                    .
                  </span>
                </p>
              )}
            </section>

            <section className="board-sheet p-4 sm:p-5">
              <h2 className="text-lg text-fg">Reviews</h2>
              <div className="mt-3">
                <CourseReviews slug={c.slug} enrolled={viewer.enrolled} myReview={viewer.myReview} />
              </div>
            </section>
          </div>

          <aside className="hidden lg:block">
            <div className="sticky top-[calc(var(--app-bar-h)+1rem)]">
              <EnrollPanel {...panel} />
            </div>
          </aside>
        </div>
      </BoardPage>
    </>
  );
}
