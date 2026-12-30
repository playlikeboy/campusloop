"use client";

import { CheckCircle2, ChevronDown, Lock } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { CourseLecture, CourseSection } from "@/server/db/schema";
import { formatClock, formatDuration } from "@/lib/courses/format";
import { cn } from "@/lib/utils";
import { lectureCount, lectureIcon } from "@/features/courses/lib/lecture-kind";

/** Only what the list shows, so the page does not carry every lecture's video, text and files. */
export type CurriculumSection = Pick<CourseSection, "id" | "title"> & {
  lectures: Pick<CourseLecture, "id" | "title" | "kind" | "isPreview" | "durationSec">[];
};

/** Section-by-section lecture list for the course page. */
export function CourseCurriculum({
  slug,
  sections,
  completedIds = [],
  enrolled,
  summary,
}: {
  slug: string;
  sections: CurriculumSection[];
  completedIds?: string[];
  enrolled: boolean;
  /** Sections, lectures and total time, under the heading. */
  summary: string;
}) {
  const [open, setOpen] = useState<Set<string>>(new Set(sections.slice(0, 1).map((s) => s.id)));
  const done = new Set(completedIds);
  const toggle = (id: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allOpen = open.size === sections.length;

  return (
    <section aria-labelledby="course-content" className="overflow-hidden board-sheet">
      <div className="flex items-start justify-between gap-3 py-3 pr-2 pl-4 sm:pl-5">
        <div className="min-w-0 pt-1">
          <h2 id="course-content" className="text-lg text-fg">
            Course content
          </h2>
          <p className="mt-0.5 text-sm tabular-nums text-fg-muted">{summary}</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(allOpen ? new Set() : new Set(sections.map((s) => s.id)))}
          className="h-11 shrink-0 cursor-pointer rounded-full px-3 text-sm font-semibold text-brand-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {allOpen ? "Collapse all" : "Expand all"}
        </button>
      </div>
      <div>
        {sections.map((s) => {
          const isOpen = open.has(s.id);
          const dur = s.lectures.reduce((a, l) => a + l.durationSec, 0);
          return (
            <div key={s.id} className="border-t border-border">
              <button
                type="button"
                onClick={() => toggle(s.id)}
                aria-expanded={isOpen}
                className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-4 py-2 text-left transition-ui hover:bg-surface-muted sm:px-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <ChevronDown
                  className={cn("size-4 shrink-0 text-fg-muted transition-ui", isOpen && "rotate-180")}
                  aria-hidden
                />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-3">
                  <span className="min-w-0 font-semibold text-fg sm:flex-1">{s.title}</span>
                  <span className="shrink-0 text-xs tabular-nums text-fg-muted">
                    {lectureCount(s.lectures.length)} · {formatDuration(dur)}
                  </span>
                </span>
              </button>
              {isOpen && (
                <ul className="pb-2">
                  {s.lectures.map((l) => {
                    const isDone = done.has(l.id);
                    const Icon = isDone ? CheckCircle2 : lectureIcon(l.kind);
                    const playable = enrolled || l.isPreview;
                    const inner = (
                      <>
                        <Icon
                          className={cn(
                            "mt-0.5 size-4 shrink-0",
                            isDone ? "text-verified-text" : "text-fg-muted"
                          )}
                          role={isDone ? "img" : undefined}
                          aria-label={isDone ? "Done" : undefined}
                          aria-hidden={!isDone}
                        />
                        <span className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                          <span
                            className={cn(
                              "min-w-0 break-words text-sm leading-snug sm:flex-1",
                              playable ? "text-fg" : "text-fg-muted"
                            )}
                          >
                            {l.title}
                          </span>
                          <span className="flex shrink-0 items-center gap-2 text-xs tabular-nums text-fg-muted">
                            {l.isPreview && !enrolled && (
                              <span className="font-semibold text-brand-text">Free preview</span>
                            )}
                            {!playable && (
                              <Lock
                                className="size-3.5 text-fg-subtle"
                                role="img"
                                aria-label="Join the course to watch"
                              />
                            )}
                            {l.durationSec > 0 && (
                              <span className="sm:w-14 sm:text-right">{formatClock(l.durationSec)}</span>
                            )}
                          </span>
                        </span>
                      </>
                    );
                    return (
                      <li key={l.id}>
                        {playable ? (
                          <Link
                            href={`/learn/${slug}/${l.id}`}
                            className="flex min-h-11 items-start gap-3 px-4 py-2.5 sm:items-center sm:pl-12 transition-ui hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                          >
                            {inner}
                          </Link>
                        ) : (
                          <div className="flex min-h-11 items-start gap-3 px-4 py-2.5 sm:items-center sm:pl-12">{inner}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
