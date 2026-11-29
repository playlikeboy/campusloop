import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { GameBreadcrumb, GameCategoryChips, GameGrid, GamePagination, GameSearchForm, GameSourceNote } from "@/components/games/game-ui";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PLAY_ROUTES } from "@/constants/play";
import {
  allGames,
  gameCategories,
  gameListHref,
  gamePath,
  GAMES_PATH,
  GAMES_PER_PAGE,
  normalizeQuery,
  paginate,
  parsePage,
  roundedGameCount,
  searchGames,
} from "@/lib/games/catalog";
import { breadcrumbJsonLd, buildMetadata, collectionPageJsonLd } from "@/lib/seo";
import { fitDescription, fitTitle } from "@/lib/seo/describe";
import { JsonLd } from "@/lib/seo/json-ld-script";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const DESCRIPTION = `${roundedGameCount()} free games that run in your browser. Puzzle, racing, sports, arcade and more. No download and no sign-up.`;

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const params = await searchParams;
  const query = normalizeQuery(params.q);
  // Clamped to the real last page, so an out-of-range ?page= never gets its own canonical.
  const { page } = paginate(query ? searchGames(query) : allGames(), parsePage(params.page));
  const title = query
    ? `Games matching "${query}"`
    : page > 1
      ? `Free online games (page ${page})`
      : `${roundedGameCount()} free online games`;
  return buildMetadata({
    title: fitTitle(title),
    description: fitDescription(DESCRIPTION, ["Works on phones and laptops"]),
    path: gameListHref(GAMES_PATH, page),
    // Each page of the list is its own indexable URL.
    keepQuery: true,
    // Search results are endless variations of the same list: keep them out, but follow the links.
    robots: query ? { index: false, follow: true } : undefined,
  });
}

export default async function GamesHubPage({ searchParams }: Props) {
  const params = await searchParams;
  const query = normalizeQuery(params.q);
  const requested = parsePage(params.page);
  const result = paginate(query ? searchGames(query) : allGames(), requested);
  if (requested !== result.page) redirect(gameListHref(GAMES_PATH, result.page, query));

  const categories = gameCategories();
  const first = (result.page - 1) * GAMES_PER_PAGE;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 pb-10">
      {!query && (
        <JsonLd
          data={[
            breadcrumbJsonLd([{ name: "Games", path: GAMES_PATH }]),
            collectionPageJsonLd({
              name: "Free online games",
              path: gameListHref(GAMES_PATH, result.page),
              description: DESCRIPTION,
              items: result.games.map((g) => ({ name: g.title, path: gamePath(g.slug) })),
              startPosition: first + 1,
            }),
          ]}
        />
      )}

      <GameBreadcrumb items={[{ name: "Play", path: PLAY_ROUTES.hub }, { name: "Games" }]} />

      <header className="space-y-1.5">
        <h1 className="text-3xl leading-tight text-balance text-fg sm:text-4xl">
          {query ? `Games matching "${query}"` : "Free games to play online"}
        </h1>
        <p className="max-w-prose text-base text-fg-muted">
          {query
            ? `${result.total} ${result.total === 1 ? "game" : "games"} found.`
            : `${roundedGameCount()} games that run in your browser. No download, no sign-up. Pick one and tap Play.`}
        </p>
      </header>

      <GameSearchForm query={query} />
      <GameCategoryChips categories={categories} />

      {result.games.length > 0 ? (
        <>
          <section aria-labelledby="games-list" className="space-y-3">
            <h2 id="games-list" className="text-xl text-fg">
              {query ? "Results" : result.page > 1 ? `All games, page ${result.page} of ${result.pages}` : "All games"}
            </h2>
            <GameGrid games={result.games} eagerCount={4} />
          </section>
          <GamePagination base={GAMES_PATH} page={result.page} pages={result.pages} query={query} />
        </>
      ) : (
        <EmptyState
          icon={SearchX}
          title="No games match that search"
          description="Try a shorter word, or pick a category."
          action={
            <Link href={GAMES_PATH} className={buttonVariants({ variant: "primary" })}>
              See all games
            </Link>
          }
          bordered
        />
      )}

      <GameSourceNote />
    </div>
  );
}
