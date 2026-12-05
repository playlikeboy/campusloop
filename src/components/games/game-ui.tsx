import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { fieldClassName } from "@/components/ui/input";
import {
  GAME_THUMB_HEIGHT,
  GAME_THUMB_WIDTH,
  type Game,
  type GameCategory,
  gameCategoryPath,
  gameListHref,
  gamePath,
  GAMES_PATH,
  pageWindow,
} from "@/lib/games/catalog";
import { cn } from "@/lib/utils";

const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg";

/** Thumbnail, title and category. The image box is 4:3 with fixed size attributes, so nothing shifts as it loads. */
export function GameCard({ game, eager = false, showCategory = true }: { game: Game; eager?: boolean; showCategory?: boolean }) {
  return (
    <li className="min-w-0">
      <Link href={gamePath(game.slug)} className={cn("group block rounded-lg", FOCUS)}>
        <span className="block aspect-4/3 overflow-hidden rounded-lg border border-border bg-surface-muted">
          {/* The feed's thumbnail host serves fixed 512x384 JPEGs; the image optimizer would add a Worker hop for no gain. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={game.thumb}
            alt=""
            width={GAME_THUMB_WIDTH}
            height={GAME_THUMB_HEIGHT}
            loading={eager ? "eager" : "lazy"}
            decoding="async"
            className="size-full object-cover"
          />
        </span>
        <span className="mt-2 line-clamp-2 block text-sm leading-snug font-semibold text-fg group-hover:text-brand-text">
          {game.title}
        </span>
        {showCategory && <span className="block text-xs text-fg-muted">{game.categoryName}</span>}
      </Link>
    </li>
  );
}

export function GameGrid({
  games,
  eagerCount = 0,
  showCategory = true,
  className,
}: {
  games: Game[];
  eagerCount?: number;
  showCategory?: boolean;
  className?: string;
}) {
  return (
    <ul className={cn("grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-4", className)}>
      {games.map((game, i) => (
        <GameCard key={game.slug} game={game} eager={i < eagerCount} showCategory={showCategory} />
      ))}
    </ul>
  );
}

function chipClass(selected: boolean) {
  return cn(
    "inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-ui pointer-coarse:h-11",
    FOCUS,
    selected ? "bg-brand text-brand-fg" : "bg-surface-muted text-fg-muted hover:bg-surface-sunken hover:text-fg"
  );
}

/** Category links. They wrap onto more rows instead of scrolling sideways. */
export function GameCategoryChips({ categories, active }: { categories: GameCategory[]; active?: string }) {
  return (
    <nav aria-label="Game categories">
      <ul className="flex flex-wrap gap-2">
        <li>
          <Link href={GAMES_PATH} aria-current={active ? undefined : "page"} className={chipClass(!active)}>
            All
          </Link>
        </li>
        {categories.map((c) => (
          <li key={c.slug}>
            <Link
              href={gameCategoryPath(c.slug)}
              aria-current={active === c.slug ? "page" : undefined}
              className={chipClass(active === c.slug)}
            >
              {c.name}
              <span className="text-xs font-medium tabular-nums opacity-80">{c.count}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Plain GET form: search works with JavaScript off and the result has its own URL. */
export function GameSearchForm({ query }: { query: string }) {
  return (
    <form action={GAMES_PATH} method="get" role="search" className="flex gap-2">
      <label htmlFor="game-search" className="sr-only">
        Search games
      </label>
      <input
        id="game-search"
        type="search"
        name="q"
        defaultValue={query}
        maxLength={60}
        placeholder="Search games"
        autoComplete="off"
        enterKeyHint="search"
        className={cn(fieldClassName, "h-11 flex-1")}
      />
      <button type="submit" className={buttonVariants({ variant: "primary" })}>
        <Search aria-hidden="true" />
        Search
      </button>
    </form>
  );
}

/** Previous, page numbers and Next as real links, so crawlers and no-JS browsers can page through. */
export function GamePagination({ base, page, pages, query }: { base: string; page: number; pages: number; query?: string }) {
  if (pages <= 1) return null;
  const step = buttonVariants({ variant: "secondary" });
  const off = cn(step, "pointer-events-none opacity-50");
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3">
      {page > 1 ? (
        <Link href={gameListHref(base, page - 1, query)} rel="prev" className={step}>
          <ChevronLeft aria-hidden="true" />
          Previous
        </Link>
      ) : (
        <span aria-disabled="true" className={off}>
          <ChevronLeft aria-hidden="true" />
          Previous
        </span>
      )}

      <ul className="order-last flex w-full flex-wrap items-center justify-center gap-1.5 sm:order-0 sm:w-auto">
        {pageWindow(page, pages).map((item, i) =>
          item === "gap" ? (
            <li key={`gap-${i}`} aria-hidden="true" className="px-1 text-fg-subtle">
              …
            </li>
          ) : (
            <li key={item}>
              <Link
                href={gameListHref(base, item, query)}
                aria-label={`Page ${item}`}
                aria-current={item === page ? "page" : undefined}
                className={cn(
                  "inline-flex size-10 items-center justify-center rounded-md text-sm font-bold tabular-nums transition-ui pointer-coarse:size-11",
                  FOCUS,
                  item === page ? "bg-brand text-brand-fg" : "bg-surface-muted text-fg-muted hover:bg-surface-sunken hover:text-fg"
                )}
              >
                {item}
              </Link>
            </li>
          )
        )}
      </ul>

      {page < pages ? (
        <Link href={gameListHref(base, page + 1, query)} rel="next" className={step}>
          Next
          <ChevronRight aria-hidden="true" />
        </Link>
      ) : (
        <span aria-disabled="true" className={off}>
          Next
          <ChevronRight aria-hidden="true" />
        </span>
      )}
    </nav>
  );
}

export type Crumb = { name: string; path?: string };

export function GameBreadcrumb({ items, className }: { items: Crumb[]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={cn("pt-2 text-sm text-fg-muted", className)}>
      <ol className="flex flex-wrap items-center gap-x-1.5">
        {items.map((item, i) => (
          <li key={item.name} className="flex min-w-0 items-center gap-x-1.5">
            {i > 0 && <span aria-hidden="true">/</span>}
            {item.path ? (
              <Link
                href={item.path}
                className={cn("inline-flex min-h-11 items-center rounded-sm font-semibold hover:text-fg", FOCUS)}
              >
                {item.name}
              </Link>
            ) : (
              <span aria-current="page" className="truncate text-fg">
                {item.name}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** One step up, sized for a thumb: "‹ Racing". Phones get this in place of the full breadcrumb trail. */
export function GameBackLink({ href, label, className }: { href: string; label: string; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "-ml-2 inline-flex min-h-11 items-center gap-1 rounded-full pr-3 pl-1 text-sm font-semibold text-fg-muted transition-ui hover:bg-surface-muted hover:text-fg",
        FOCUS,
        className
      )}
    >
      <ChevronLeft className="size-5" aria-hidden="true" />
      {label}
    </Link>
  );
}

/** Where the games come from and what to expect inside the frame. */
export function GameSourceNote({ className }: { className?: string }) {
  return (
    <p className={cn("text-sm text-fg-muted", className)}>
      Games are made by independent developers and load from{" "}
      <a
        href="https://gamemonetize.com"
        target="_blank"
        rel="nofollow noopener noreferrer"
        className="font-semibold text-brand-text hover:underline"
      >
        GameMonetize
      </a>
      . A game may show its own ads. CampusLoop does not make or host these games.
    </p>
  );
}
