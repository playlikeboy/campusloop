import { allGames, gameCategories, gameCategoryPath, gamePath, GAMES_PATH, isIndexableGame } from "@/server/games/catalog";
import { buildUrlset, type SitemapEntry, xmlResponse } from "@/server/seo/sitemap";
import { withSitemapCache } from "@/app/sitemaps/cache-headers";

/**
 * Embeddable games: the hub, every category and every game page that is
 * indexable. Built from the static catalog, so it needs no database.
 * Paginated list pages (?page=2) are reachable by links and left out here.
 */
export function GET() {
  const entries: SitemapEntry[] = [
    { path: GAMES_PATH, priority: 0.8, changefreq: "weekly" },
    ...gameCategories().map(
      (c): SitemapEntry => ({ path: gameCategoryPath(c.slug), priority: 0.7, changefreq: "weekly" })
    ),
    ...allGames()
      .filter(isIndexableGame)
      .map(
        (g): SitemapEntry => ({
          path: gamePath(g.slug),
          priority: 0.5,
          changefreq: "monthly",
          images: [{ loc: g.thumb, title: g.title }],
        })
      ),
  ];
  return withSitemapCache(xmlResponse(buildUrlset(entries), 86400, 604800));
}
