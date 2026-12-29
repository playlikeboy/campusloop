/**
 * Handles that would collide with a real route or impersonate the platform.
 * Vanity profiles live at `/@handle`, so these are about `/u/` style links and
 * about not letting anyone register `admin` or `support`.
 */
export const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  "pricing",
  "refunds",
  "plans",
  "plan",
  "admin",
  "administrator",
  "api",
  "app",
  "campusloop",
  "contact",
  "help",
  "login",
  "logout",
  "merchant",
  "moderator",
  "official",
  "privacy",
  "root",
  "safety",
  "settings",
  "signin",
  "signup",
  "staff",
  "support",
  "system",
  "team",
  "tech",
  "loop_tech",
  "campusloop_tech",
  "tech_desk",
  "terms",
  "undefined",
  "null",
]);

const MAX_LENGTH = 30;
const MIN_LENGTH = 3;

/** Turns an email name into a handle: "Aarav.Sharma+x" becomes "aarav_sharma_x". Always 3 to 24 characters. */
export function usernameBase(raw: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/_{2,}/g, "_")
    .replace(/^_+|_+$/g, "")
    // Room for a number at the end.
    .slice(0, MAX_LENGTH - 6)
    .replace(/_+$/, "");
  return clean.length >= MIN_LENGTH ? clean : "student";
}

/**
 * The base when nobody has it, else the base with the first free number, so
 * the sign-up form never opens with a name that is already taken.
 */
export function freeUsername(base: string, taken: Iterable<string>): string {
  const used = new Set(Array.from(taken, (name) => name.toLowerCase()));
  const isFree = (name: string) => !used.has(name) && !RESERVED_USERNAMES.has(name);
  if (isFree(base)) return base;
  for (let n = 2; n <= used.size + 2; n++) {
    const candidate = `${base}${n}`;
    if (isFree(candidate)) return candidate;
  }
  return `${base}${used.size + 3}`;
}
