/**
 * Cloudflare Turnstile, shared by browser and server.
 *
 * The site key is public: it is in the page source of every form that uses it.
 * It is written here, not in a build variable, so a build that forgets the
 * variable can never ship forms the server then refuses. The secret half is the
 * Worker secret TURNSTILE_SECRET_KEY.
 *
 * The key only works on campusloop.space. For a local test set both values to
 * Cloudflare's test keys (see .env.example).
 */
const PRODUCTION_SITE_KEY = "0x4AAAAAAHJTb9tysy4Snq8N";

export const TURNSTILE_SITE_KEY =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ||
  (process.env.NODE_ENV === "production" ? PRODUCTION_SITE_KEY : "");

/** One name per form. A token made for one form is refused by the others. */
export type TurnstileAction = "join" | "ask" | "college_request";

export const HUMAN_CHECK_FAILED =
  "We couldn't confirm you're a person. Finish the check if you see one, then try again. If nothing shows, turn off your ad blocker and reload the page.";
