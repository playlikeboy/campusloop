/** Addresses that are in every snapshot, because no sitemap lists them and people or machines still use them. */

export const EXTRA_PAGES = [
  // Entrances. Some are kept out of search on purpose and have to stay out.
  "/",
  "/feeds",
  "/explore",
  "/reels",
  "/sign-in",
  "/sign-up",
  "/confessions",
  // Pages that may be indexed although no sitemap lists them.
  "/academics/study-material",
  "/events/category/hackathons",
  "/events/closed",
  "/posts/poll",
  "/play/season",
  // Files for machines.
  "/robots.txt",
  "/sitemap.xml",
  "/feed.xml",
  "/articles/feed.xml",
  "/llms.txt",
  "/llms-full.txt",
  "/BingSiteAuth.xml",
  "/ff35ddf54af340798feb9034fcd9d317.txt",
];

/** Old addresses that must keep leading somewhere. A test asks for one example per permanent redirect in next.config.ts. */
export const OLD_ADDRESSES = [
  // next.config.ts
  "/academics/sources",
  "/c/notes-and-pyqs",
  "/discover",
  "/search",
  "/app",
  "/u/campusloop",
  "/streak",
  "/ecosystem",
  "/overview",
  "/dating",
  "/dating/discover",
  "/dating/likes",
  // src/middleware.ts and two routes
  "/app/explore",
  "/colleges/bitmesra",
  "/a/uv-for-students-python-packages-rust-speed-18dc4e",
];
