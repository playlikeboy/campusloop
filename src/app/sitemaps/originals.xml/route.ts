import { decideAccess } from "@/lib/originals/schedule";
import { episodePath, showPath } from "@/lib/originals/view";
import { readShows } from "@/server/originals/catalog";
import { buildUrlset, type SitemapEntry, xmlResponse } from "@/server/seo/sitemap";
import { withSitemapCache } from "@/server/seo/sitemap-cache-headers";

export const dynamic = "force-dynamic";

/** The series, every show, and every episode that is out. Coming episodes are noindex and stay out. */
export async function GET() {
  const now = Date.now();
  const shows = await readShows(now);
  const entries: SitemapEntry[] = [
    { path: "/originals", priority: 0.8, changefreq: "daily" },
    ...shows.flatMap((show): SitemapEntry[] => [
      { path: showPath(show.slug), priority: 0.8, changefreq: "daily" },
      ...show.episodes
        .filter((episode) => decideAccess({ ...episode, isMember: false, now }) === "open")
        .map(
          (episode): SitemapEntry => ({
            path: episodePath(show.slug, episode.number),
            lastmod: episode.at,
            priority: 0.6,
            changefreq: "monthly",
            images: episode.cover ? [{ loc: episode.cover, title: episode.title }] : undefined,
          })
        ),
    ]),
  ];
  return withSitemapCache(xmlResponse(buildUrlset(entries)));
}
