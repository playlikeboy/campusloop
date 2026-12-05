/**
 * Official CampusLoop social channels, in display priority order.
 * Single source for every footer, the pitch page and JSON-LD `sameAs`.
 */
export const SOCIAL_LINKS = {
  instagram: {
    url: "https://www.instagram.com/campusloop.space/",
    handle: "@campusloop.space",
    label: "Instagram",
  },
  telegram: {
    url: "https://t.me/campusloop",
    handle: "t.me/campusloop",
    label: "Telegram",
  },
  linkedin: {
    url: "https://www.linkedin.com/company/mycampusloop/",
    handle: "CampusLoop",
    label: "LinkedIn",
  },
  x: {
    url: "https://x.com/mycampusloop",
    handle: "@mycampusloop",
    label: "X",
  },
  bluesky: {
    url: "https://bsky.app/profile/campusloop.bsky.social",
    handle: "@campusloop.bsky.social",
    label: "Bluesky",
  },
} as const;

/** @campusloopbot: opens the app inside Telegram and answers /help. Not a social profile, so not in SOCIAL_LINKS. */
export const TELEGRAM_BOT = {
  url: "https://t.me/campusloopbot",
  handle: "@campusloopbot",
  label: "Telegram bot",
} as const;

export const SOCIAL_SAME_AS = Object.values(SOCIAL_LINKS).map((s) => s.url);
