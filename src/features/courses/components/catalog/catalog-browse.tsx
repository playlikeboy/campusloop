import { ArrowUpRight, BookMarked, Plus } from "lucide-react";
import Link from "next/link";
import { BoardPage } from "@/features/shell/components/board-page";
import { Button } from "@/ui/button";
import type { Course } from "@/server/db/schema";
import { type CatalogParams, categorySlug } from "@/lib/courses/catalog-params";
import { PROMOTION } from "@/lib/courses/promotion";
import { CategoryNav } from "./category-nav";
import { ContinueLearning } from "./continue-learning";
import { CourseListItem } from "./course-list-item";
import { CourseRow } from "./course-row";
import { CatalogPagination } from "./pagination";
import { CatalogSearchBar } from "./search-bar";

interface Props {
  params: CatalogParams;
  rows: { key: string; title: string; category?: string; courses: Course[] }[];
  categories: { category: string; count: number }[];
  all: { courses: Course[]; total: number; pages: number };
}

const ROW_HREF: Record<string, string> = {
  universities: "/courses?source=university",
  hindi: "/courses?lang=hindi",
  popular: "#all-courses",
  trending: "/courses?sort=trending",
  rating: "/courses?sort=rating",
  newest: "/courses?sort=newest",
};

/** /courses home: search, topics, continue, curated rows, then the full paginated list. */
export function CatalogBrowse({ params, rows, categories, all }: Props) {
  return (
    <BoardPage
      loose
      className="max-w-6xl"
      title="Free courses"
      description="Video courses from universities and YouTube teachers. Track your progress and get a certificate when you finish."
      actions={
        <>
          <Button asChild variant="secondary" className="max-sm:w-11 max-sm:px-0">
            <Link href="/courses/my" aria-label="My learning">
              <BookMarked aria-hidden /> <span className="max-sm:hidden">My learning</span>
            </Link>
          </Button>
          <Button asChild>
            <Link href="/courses/new">
              <Plus aria-hidden /> Create
            </Link>
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <CatalogSearchBar />
        <CategoryNav categories={categories} active={null} />
      </div>

      <div className="mt-6 sm:mt-8">
        <ContinueLearning />
        {rows.map((r) => (
          <CourseRow
            key={r.key}
            title={r.title}
            courses={r.courses}
            href={r.category ? `/courses/category/${categorySlug(r.category)}` : ROW_HREF[r.key]}
          />
        ))}
      </div>

      <section
        aria-labelledby="teach"
        className="mt-8 flex flex-col gap-3 board-sheet p-4 sm:flex-row sm:items-center sm:gap-4 sm:p-5"
      >
        <div className="min-w-0 flex-1">
          <h2 id="teach" className="text-lg text-fg">
            Teach what you know
          </h2>
          <p className="mt-1 text-sm text-fg-muted">
            Your course shows up for students at your college first. Once {PROMOTION.minLearners} people join
            and rate it well, it joins this catalog.
          </p>
        </div>
        <Button asChild variant="secondary" className="shrink-0">
          <Link href="/courses/new">Make a course</Link>
        </Button>
      </section>

      <section className="mt-8" aria-labelledby="all-courses">
        <div className="mb-3 flex items-end justify-between gap-3">
          <h2 id="all-courses" className="text-xl text-fg">
            All courses
          </h2>
          <p className="text-sm tabular-nums text-fg-muted">{all.total.toLocaleString("en-IN")} courses</p>
        </div>
        <ul className="divide-y divide-border overflow-hidden board-sheet">
          {all.courses.map((c) => (
            <li key={c.id}>
              <CourseListItem course={c} />
            </li>
          ))}
        </ul>
        <CatalogPagination params={params} pages={all.pages} />
      </section>

      <p className="mt-8 text-sm text-fg-muted">
        Practising for placements?{" "}
        <a
          href="https://dsaloop.campusloop.space"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-0.5 font-semibold text-brand-text underline-offset-2 hover:underline"
        >
          Try DSALoop <ArrowUpRight className="size-3.5" aria-hidden />
        </a>
      </p>
    </BoardPage>
  );
}
