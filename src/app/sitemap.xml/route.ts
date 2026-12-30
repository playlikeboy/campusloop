import { buildSitemapIndex, xmlResponse } from "@/server/seo/sitemap";
import { withSitemapCache } from "@/server/seo/sitemap-cache-headers";

// Only surfaces that are public, indexable and non-anonymous belong here.
// Profiles and reels are deliberately absent: profiles are noindex and /reels
// redirects to the feed. Comments lists only long, named comments on indexable posts.
const SITEMAPS = ["static", "colleges", "posts", "comments", "communities", "articles", "events", "academics", "games", "originals"];

export function GET() {
  return withSitemapCache(xmlResponse(buildSitemapIndex(SITEMAPS), 3600, 18000));
}
