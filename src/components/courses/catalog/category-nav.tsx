import Link from "next/link";
import { categorySlug } from "@/lib/courses/catalog-params";
import { cn } from "@/lib/utils";

/** Swipeable topic chips; each is a real /courses/category/<slug> link. */
export function CategoryNav({
  categories,
  active,
}: {
  categories: { category: string }[];
  active: string | null;
}) {
  return (
    <nav
      aria-label="Course topics"
      className="no-scrollbar -mx-[var(--gutter)] flex gap-2 overflow-x-auto px-[var(--gutter)] sm:mx-0 sm:px-0"
    >
      <Link href="/courses" aria-current={!active ? "page" : undefined} className={chip(!active)}>
        All
      </Link>
      {categories.map((c) => (
        <Link
          key={c.category}
          href={`/courses/category/${categorySlug(c.category)}`}
          aria-current={active === c.category ? "page" : undefined}
          className={chip(active === c.category)}
        >
          {c.category}
        </Link>
      ))}
    </nav>
  );
}

const chip = (on: boolean) =>
  cn(
    "flex h-11 shrink-0 items-center rounded-full px-4 text-sm font-medium transition-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    on ? "bg-brand text-brand-fg" : "bg-surface-muted text-fg-muted hover:bg-surface-sunken hover:text-fg"
  );
