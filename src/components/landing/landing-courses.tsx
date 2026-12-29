import Link from "next/link";
import { CourseCard } from "@/components/courses/course-card";
import { Button } from "@/components/ui/button";
import type { Course } from "@/db/schema";
import { LANDING_CONTAINER } from "./landing-hero";

/** How many courses the landing page shows. Two rows of three on a desktop. */
export const LANDING_COURSE_COUNT = 6;

/** First thing under the hero: real courses to start now. Most visitors come for one. */
export function LandingCourses({ courses }: { courses: Course[] }) {
  if (courses.length === 0) return null;
  return (
    <section
      id="learn"
      className={`${LANDING_CONTAINER} pt-28 pb-4 lg:pt-36`}
      aria-labelledby="landing-courses-title"
    >
      <h2
        id="landing-courses-title"
        className="max-w-[16ch] text-balance text-[length:var(--text-display-s)] leading-none text-fg"
      >
        Press play, no account needed
      </h2>
      <p className="mt-4 max-w-[52ch] text-pretty text-[length:var(--text-lead)] leading-snug text-fg-muted">
        The first lectures play right away. Join when you want to save your place and get the certificate.
      </p>
      <ul className="mt-8 grid gap-3 sm:grid-cols-2 sm:gap-5 lg:mt-12 lg:grid-cols-3 [--sheet-inline:0px] [--sheet-radius:var(--radius-lg)]">
        {courses.slice(0, LANDING_COURSE_COUNT).map((course) => (
          <li key={course.id} className="min-w-0">
            <CourseCard course={course} rowOnPhone />
          </li>
        ))}
      </ul>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Button asChild size="lg">
          <Link href="/courses">See all courses</Link>
        </Button>
        <Button asChild size="lg" variant="secondary">
          <Link href="/academics">Notes and past papers</Link>
        </Button>
      </div>
    </section>
  );
}
