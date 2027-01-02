"use client";

import Link from "next/link";
import { useMyLearning } from "@/features/courses/hooks/use-courses";
import { useProfile } from "@/features/session/hooks/use-profile";
import { CourseCard } from "@/features/courses/components/course-card";
import { progressPercent } from "@/features/courses/lib/progress-percent";

/** "Continue" row for signed-in learners with unfinished courses. */
export function ContinueLearning() {
  const { profile } = useProfile();
  const { data } = useMyLearning(Boolean(profile?.id));
  const items = (data?.learning ?? []).filter((l) => !l.completedAt).slice(0, 8);
  if (items.length === 0) return null;
  return (
    <section className="mb-6 sm:mb-8" aria-labelledby="continue-learning">
      <div className="mb-1 flex items-center justify-between gap-3 sm:mb-3">
        <h2 id="continue-learning" className="min-w-0 truncate text-lg text-fg sm:text-xl">
          Pick up where you left off
        </h2>
        <Link
          href="/courses/my"
          className="flex h-11 items-center text-sm font-semibold text-brand-text hover:underline"
        >
          My learning
        </Link>
      </div>
      <ul className="no-scrollbar -mx-[var(--gutter)] flex snap-x snap-mandatory scroll-px-[var(--gutter)] gap-3 overflow-x-auto px-[var(--gutter)] pb-2 [--sheet-inline:0px] [--sheet-radius:var(--radius-lg)] sm:mx-0 sm:scroll-px-0 sm:px-0">
        {items.map((l) => {
          const pct = progressPercent(l.completedLectures, l.course.lecturesCount);
          return (
            <li key={l.course.id} className="w-[64%] max-w-64 shrink-0 snap-start sm:w-60">
              <CourseCard
                course={l.course}
                progress={pct}
                href={`/learn/${l.course.slug}${l.lastLectureId ? `/${l.lastLectureId}` : ""}`}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
