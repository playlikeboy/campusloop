import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { GameBreadcrumb, GameCategoryChips, GameGrid, GamePagination, GameSourceNote } from "@/features/games/components/game-ui";
import { PLAY_ROUTES } from "@/config/play";
import { gameCategories, GAMES_PER_PAGE, gamesInCategory, getGameCategory, paginate, parsePage } from "@/server/games/catalog";
import { gameCategoryPath, gameListHref, gamePath, GAMES_PATH } from "@/lib/games/paths";
import { breadcrumbJsonLd, buildMetadata, collectionPageJsonLd } from "@/lib/seo";
import { fitDescription, fitTitle } from "@/lib/seo/describe";
import { JsonLd } from "@/lib/seo/json-ld-script";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** "puzzle" reads better than "Puzzle" in the middle of a sentence; "Dress up" stays two words. */
const inSentence = (name: string) => name.toLowerCase();

function describe(name: string, count: number, sample: string[]): string {
  return fitDescription(`${count} free ${inSentence(name)} games to play in your browser`, [
    sample.length > 0 ? `Try ${sample.join(", ")}` : null,
    "No download and no sign-up",
  ]);
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const category = getGameCategory((await params).slug);
  if (!category) notFound();
  const all = gamesInCategory(category.slug);
  // Clamped to the real last page, so an out-of-range ?page= never gets its own canonical.
  const { page } = paginate(all, parsePage((await searchParams).page));
  const sample = all.slice(0, 3).map((g) => g.title);
  return buildMetadata({
    title: fitTitle(`Free ${inSentence(category.name)} games${page > 1 ? ` (page ${page})` : ""}`),
    description: describe(category.name, category.count, sample),
    path: gameListHref(gameCategoryPath(category.slug), page),
    keepQuery: true,
  });
}

export default async function GameCategoryPage({ params, searchParams }: Props) {
  const category = getGameCategory((await params).slug);
  if (!category) notFound();
  const base = gameCategoryPath(category.slug);
  const requested = parsePage((await searchParams).page);
  const all = gamesInCategory(category.slug);
  const result = paginate(all, requested);
  if (requested !== result.page) redirect(gameListHref(base, result.page));

  const heading = `Free ${inSentence(category.name)} games`;
  const first = (result.page - 1) * GAMES_PER_PAGE;

  return (
    <div className="board-bleed-out mx-auto w-full max-w-5xl space-y-6 pb-10">
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: "Games", path: GAMES_PATH },
            { name: category.name, path: base },
          ]),
          collectionPageJsonLd({
            name: heading,
            path: gameListHref(base, result.page),
            description: describe(category.name, category.count, all.slice(0, 3).map((g) => g.title)),
            items: result.games.map((g) => ({ name: g.title, path: gamePath(g.slug) })),
            startPosition: first + 1,
          }),
        ]}
      />

      <GameBreadcrumb
        items={[{ name: "Play", path: PLAY_ROUTES.hub }, { name: "Games", path: GAMES_PATH }, { name: category.name }]}
      />

      <header className="space-y-1">
        <h1 className="text-3xl text-balance text-fg">{heading}</h1>
        <p className="max-w-prose text-sm text-fg-muted">
          {category.count} {inSentence(category.name)} games that run in your browser. No download, no sign-up.
          {result.pages > 1 ? ` Page ${result.page} of ${result.pages}.` : ""}
        </p>
      </header>

      <GameCategoryChips categories={gameCategories()} active={category.slug} />
      <GameGrid games={result.games} eagerCount={4} showCategory={false} />
      <GamePagination base={base} page={result.page} pages={result.pages} />
      <GameSourceNote />
    </div>
  );
}
