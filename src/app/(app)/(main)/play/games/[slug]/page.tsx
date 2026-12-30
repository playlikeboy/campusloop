import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GamePlayer } from "@/features/games/components/game-player";
import { GameBackLink, GameBreadcrumb, GameGrid, GameSourceNote } from "@/features/games/components/game-ui";
import { Badge } from "@/ui/badge";
import { PLAY_ROUTES } from "@/config/play";
import { type Game, getGame, isIndexableGame, relatedGames } from "@/server/games/catalog";
import { GAME_THUMB_HEIGHT, GAME_THUMB_WIDTH, gameCategoryPath, gamePath, GAMES_PATH } from "@/lib/games/paths";
import { absoluteUrl, breadcrumbJsonLd, buildMetadata } from "@/lib/seo";
import { fitDescription, fitTitle } from "@/lib/seo/describe";
import { JsonLd } from "@/lib/seo/json-ld-script";

type Props = { params: Promise<{ slug: string }> };

function metaDescription(game: Game): string {
  return fitDescription(game.summary, [
    `Play ${game.title} free in your browser`,
    game.mobile ? "Works on phones and laptops" : "Best on a laptop",
  ]);
}

/** schema.org VideoGame for a free browser game we embed but do not publish. */
function videoGameJsonLd(game: Game) {
  return {
    "@type": "VideoGame",
    name: game.title,
    description: game.description,
    url: absoluteUrl(gamePath(game.slug)),
    image: game.thumb,
    genre: game.categoryName,
    keywords: game.tags.length > 0 ? game.tags.join(", ") : undefined,
    playMode: game.category === "multiplayer" ? "MultiPlayer" : "SinglePlayer",
    applicationCategory: "Game",
    gamePlatform: "Web browser",
    operatingSystem: "Any",
    inLanguage: "en",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: 0, priceCurrency: "INR", availability: "https://schema.org/InStock" },
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const game = getGame((await params).slug);
  if (!game) notFound();
  const indexable = isIndexableGame(game);
  return buildMetadata({
    title: fitTitle(`${game.title}: play free online`),
    description: metaDescription(game),
    path: gamePath(game.slug),
    image: { url: game.thumb, width: GAME_THUMB_WIDTH, height: GAME_THUMB_HEIGHT, alt: `${game.title} screenshot` },
    keywords: game.tags.length > 0 ? game.tags : undefined,
    // A page with almost no text of its own is thin: keep it out of the index but follow its links.
    robots: indexable ? { index: true, follow: true, "max-image-preview": "large" } : { index: false, follow: true },
  });
}

export default async function GamePage({ params }: Props) {
  const game = getGame((await params).slug);
  if (!game) notFound();
  const related = relatedGames(game, 8);
  const categoryPath = gameCategoryPath(game.category);

  return (
    <article className="board-bleed-out mx-auto w-full max-w-3xl space-y-6 pb-10">
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: "Games", path: GAMES_PATH },
            { name: game.categoryName, path: categoryPath },
            { name: game.title, path: gamePath(game.slug) },
          ]),
          videoGameJsonLd(game),
        ]}
      />

      <div className="-mb-3 pt-1 sm:hidden">
        <GameBackLink href={categoryPath} label={game.categoryName} />
      </div>
      <GameBreadcrumb
        className="hidden sm:block"
        items={[
          { name: "Play", path: PLAY_ROUTES.hub },
          { name: "Games", path: GAMES_PATH },
          { name: game.categoryName, path: categoryPath },
          { name: game.title },
        ]}
      />

      <header className="space-y-3">
        <h1 className="text-3xl text-balance text-fg">{game.title}</h1>
        <div className="flex flex-wrap gap-2">
          <Badge variant="neutral">{game.categoryName}</Badge>
          <Badge variant="neutral">Free</Badge>
          <Badge variant="neutral">{game.mobile ? "Works on phones" : "Best on a laptop"}</Badge>
        </div>
      </header>

      <GamePlayer
        title={game.title}
        embedUrl={game.embedUrl}
        poster={game.thumb}
        posterWidth={GAME_THUMB_WIDTH}
        posterHeight={GAME_THUMB_HEIGHT}
        width={game.width}
        height={game.height}
      />

      <section aria-labelledby="game-about" className="space-y-2 board-sheet p-4 sm:p-5">
        <h2 id="game-about" className="text-xl text-fg">
          About {game.title}
        </h2>
        <p className="max-w-prose text-base text-fg">{game.description}</p>
        {game.tags.length > 0 && (
          <ul className="flex flex-wrap gap-x-2 gap-y-3 pt-1" aria-label="Tags">
            {game.tags.map((tag) => (
              <li key={tag}>
                {/* The chip stays small; an invisible ::after layer gives it a 44 px tap area. */}
                <Badge
                  variant="outline"
                  className="relative overflow-visible after:absolute after:left-1/2 after:top-1/2 after:h-11 after:w-full after:min-w-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-['']"
                  render={<Link href={`${GAMES_PATH}?q=${encodeURIComponent(tag)}`} rel="nofollow" />}
                >
                  {tag}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </section>

      {game.howToPlay && (
        <section aria-labelledby="game-how" className="space-y-2 board-sheet p-4 sm:p-5">
          <h2 id="game-how" className="text-xl text-fg">
            How to play
          </h2>
          <p className="max-w-prose text-base text-fg">{game.howToPlay}</p>
        </section>
      )}

      {related.length > 0 && (
        <section aria-labelledby="game-related" className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 id="game-related" className="text-xl text-fg">
              More {game.categoryName.toLowerCase()} games
            </h2>
            <Link href={categoryPath} className="text-sm font-semibold text-brand-text hover:underline">
              See all
            </Link>
          </div>
          <GameGrid games={related} showCategory={false} />
        </section>
      )}

      <GameSourceNote />
    </article>
  );
}
