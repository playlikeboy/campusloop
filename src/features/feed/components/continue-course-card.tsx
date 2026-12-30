"use client";

import { GraduationCap, Play, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ProgressBar } from "@/features/courses/components/progress-bar";
import { Button } from "@/ui/button";
import type { MyLearningResponse } from "@/features/courses/hooks/use-courses";
import { nextToContinue } from "@/lib/courses/continue";

const HIDDEN_KEY = "campusloop_continue_hidden";
const HIDE_DAYS = 7;

/** Slug of the course the member closed in the last week, if any. */
function readHidden(): string | null {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(HIDDEN_KEY) : null;
    const entry = raw ? (JSON.parse(raw) as { slug: string; until: number }) : null;
    return entry && entry.until > Date.now() ? entry.slug : null;
  } catch {
    return null;
  }
}

type Learning = MyLearningResponse["learning"];

/** The course to offer at the top of the feed, or null when there is none or the member closed it this week. */
export function useContinueCourse(learning: Learning): { next: Learning[number] | null; hide: () => void } {
  const [hidden, setHidden] = useState(readHidden);
  const latest = nextToContinue(learning);
  const next = latest && latest.course.slug !== hidden ? latest : null;

  function hide() {
    if (!next) return;
    const { slug } = next.course;
    setHidden(slug);
    try {
      const until = Date.now() + HIDE_DAYS * 86_400_000;
      localStorage.setItem(HIDDEN_KEY, JSON.stringify({ slug, until }));
    } catch {
      // Private mode or blocked storage: it stays hidden for this visit.
    }
  }

  return { next, hide };
}

/**
 * Top of the feed for someone in the middle of a course: the one thing they are
 * most likely to have come back for. Closing it hides that course for a week.
 */
export function ContinueCourseCard({ next, onHide }: { next: Learning[number]; onHide: () => void }) {
  const { course, completedLectures, lastLectureId } = next;
  const href = `/learn/${course.slug}${lastLectureId ? `/${lastLectureId}` : ""}`;
  const percent = course.lecturesCount ? (completedLectures / course.lecturesCount) * 100 : 0;

  return (
    <section aria-labelledby="continue-course" className="board-sheet relative flex gap-3 p-3 sm:gap-4 sm:p-4">
      <Link
        href={href}
        tabIndex={-1}
        aria-hidden="true"
        className="relative aspect-video w-28 shrink-0 self-start overflow-hidden rounded-md bg-surface-muted sm:w-40"
      >
        {course.thumbnailUrl ? (
          <img src={course.thumbnailUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-fg-subtle">
            <GraduationCap className="size-8" aria-hidden />
          </span>
        )}
      </Link>
      <div className="min-w-0 flex-1">
        <h2 id="continue-course" className="line-clamp-2 pr-9 text-base font-semibold leading-snug text-fg">
          {course.title}
        </h2>
        <p className="mt-0.5 text-sm tabular-nums text-fg-muted">
          {completedLectures > 0
            ? `${completedLectures} of ${course.lecturesCount} lectures done`
            : `${course.lecturesCount} lectures`}
        </p>
        <ProgressBar value={percent} label={`${course.title} progress`} className="mt-2" />
        <Button asChild size="sm" className="mt-3">
          <Link href={href}>
            <Play aria-hidden /> Continue
          </Link>
        </Button>
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onHide}
        aria-label={`Hide ${course.title} for a week`}
        className="absolute right-1.5 top-1.5"
      >
        <X />
      </Button>
    </section>
  );
}
