"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useId, useRef } from "react";
import { Button } from "@/ui/button";
import type { Course } from "@/server/db/schema";
import { CourseCard } from "@/features/courses/components/course-card";

/** Horizontal, swipeable row of course cards. */
export function CourseRow({ title, href, courses }: { title: string; href?: string; courses: Course[] }) {
  const track = useRef<HTMLUListElement>(null);
  const headingId = useId();
  if (courses.length === 0) return null;
  const scroll = (dir: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <section className="mt-6 first:mt-0 sm:mt-8" aria-labelledby={headingId}>
      <div className="mb-1 flex items-center justify-between gap-3 sm:mb-3">
        <h2 id={headingId} className="min-w-0 truncate text-lg text-fg sm:text-xl">
          {title}
        </h2>
        <div className="flex items-center gap-1">
          {href && (
            <Link
              href={href}
              className="flex h-11 items-center px-2 text-sm font-semibold text-brand-text hover:underline"
              aria-label={`See all: ${title}`}
            >
              See all
            </Link>
          )}
          <Button
            variant="circleIcon"
            size="icon-sm"
            onClick={() => scroll(-1)}
            aria-label={`Scroll ${title} back`}
            className="hidden sm:inline-flex"
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="circleIcon"
            size="icon-sm"
            onClick={() => scroll(1)}
            aria-label={`Scroll ${title} forward`}
            className="hidden sm:inline-flex"
          >
            <ChevronRight />
          </Button>
        </div>
      </div>
      <ul
        ref={track}
        className="no-scrollbar -mx-[var(--gutter)] flex snap-x snap-mandatory scroll-px-[var(--gutter)] gap-3 overflow-x-auto px-[var(--gutter)] pb-2 [--sheet-inline:0px] [--sheet-radius:var(--radius-lg)] sm:mx-0 sm:scroll-px-0 sm:px-0"
      >
        {courses.map((c) => (
          <li key={c.id} className="w-[64%] max-w-64 shrink-0 snap-start sm:w-60">
            <CourseCard course={c} />
          </li>
        ))}
      </ul>
    </section>
  );
}
