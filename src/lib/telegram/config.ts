/**
 * Fixed facts about the CampusLoop Telegram bot and group.
 * Secrets (bot token, webhook secret) live in env, never here.
 */

export const TELEGRAM_BOT_USERNAME = "campusloopbot";
export const TELEGRAM_BOT_ID = 9111914102;
export const TELEGRAM_BOT_URL = `https://t.me/${TELEGRAM_BOT_USERNAME}`;

export const TELEGRAM_GROUP_URL = "https://t.me/campusloop";
/** The CampusLoop supergroup (forum). Welcome and anti-spam only run here. */
export const TELEGRAM_GROUP_CHAT_ID = -1005784588066;
/** Pinned rules message in the group. */
export const TELEGRAM_RULES_MESSAGE_ID = 12;
export const TELEGRAM_RULES_URL = `${TELEGRAM_GROUP_URL}/${TELEGRAM_RULES_MESSAGE_ID}`;

/** Forum topic thread ids in the group. */
export const TELEGRAM_TOPICS = {
  announcements: 5,
  introductions: 6,
  events: 7,
  jobs: 8,
  studyHelp: 9,
  memes: 10,
  feedback: 11,
} as const;

export const INSTAGRAM_URL = "https://www.instagram.com/campusloop.space/";
export const SITE_ORIGIN = "https://campusloop.space";

/** A campusloop.space link tagged so visits from Telegram show up in analytics. */
export function telegramAppUrl(path: string, medium: "bot" | "group" = "bot", campaign?: string): string {
  const url = new URL(path, SITE_ORIGIN);
  url.searchParams.set("utm_source", "telegram");
  url.searchParams.set("utm_medium", medium);
  if (campaign) url.searchParams.set("utm_campaign", campaign);
  return url.toString();
}
