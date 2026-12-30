/** Site-wide SEO constants shared by metadata, JSON-LD, sitemaps and feeds. */

export const SITE_URL = "https://campusloop.space";
export const SITE_NAME = "CampusLoop";
export const TITLE_TEMPLATE = `%s · ${SITE_NAME}`;
/** Title of the home page, and the fallback for a page that sets none. */
export const SITE_TITLE = `${SITE_NAME}: the social app for college students`;
export const SITE_DESCRIPTION =
  "CampusLoop is the social app for college students, started in India and open worldwide. Post, confess, vote, make plans and chat with people at your own college and on other campuses. Free to join with any email.";
export const TWITTER_HANDLE = "@mycampusloop";
export const SITE_LOCALE = "en_IN";

/** Static fallback share image. Regenerate with scripts/brand-assets/render.mjs. */
export const DEFAULT_OG_IMAGE = {
  url: `${SITE_URL}/og-image.png`,
  width: 1200,
  height: 630,
  alt: "CampusLoop, the social app for college students: where college hangs out",
} as const;

/** Turns "/safety", "safety" or a full URL into an absolute campusloop.space URL. */
export function absoluteUrl(path = "/"): string {
  if (/^https?:\/\//i.test(path)) return path;
  const clean = path.startsWith("/") ? path : `/${path}`;
  return clean === "/" ? SITE_URL : `${SITE_URL}${clean}`;
}
