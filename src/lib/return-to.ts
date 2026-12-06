import { sanitizeReturnTo } from "./auth-redirect";

/**
 * Where to send someone after sign-up and onboarding.
 *
 * The auth page stores the sanitized path in the `cl_return_to` cookie, so it
 * survives OAuth round trips and the hop through /onboarding, which the
 * `returnTo` query parameter does not. Onboarding (and /auth/continue after
 * sign-in) reads it as a fallback and clears it once used.
 */

export const RETURN_TO_COOKIE = "cl_return_to";
/** 30 minutes: long enough to finish sign-up, short enough not to surprise someone later. */
export const RETURN_TO_MAX_AGE = 30 * 60;
const MAX_LENGTH = 512;

/**
 * A same-origin path, or null. Only paths are accepted: it must start with
 * "/" and not "//" or "/\", with no whitespace or control characters, and it
 * must not point back at an auth page (that would loop).
 */
export function safeReturnTo(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (!value || value.length > MAX_LENGTH) return null;
  if (!isPlainPath(value)) return null;
  const clean = sanitizeReturnTo(value);
  if (!clean || !isPlainPath(clean)) return null;
  return clean;
}

function isPlainPath(value: string): boolean {
  if (!value.startsWith("/") || value.startsWith("//")) return false;
  // Backslashes are read as "/" by browsers, so "/\evil.com" is protocol-relative.
  // biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point
  return !/[\\\s\u0000-\u001f\u007f]/.test(value);
}

/** True for course pages and the lecture player: /courses, /courses/<slug>, /learn/<slug>/... */
export function isCourseReturnTo(path: string | null | undefined): boolean {
  if (!path) return false;
  return /^\/(courses|learn)(\/|$|\?|#)/.test(path);
}

/** The course slug in a /courses/<slug> or /learn/<slug>/<lecture> path, or null. */
export function courseSlugFromReturnTo(path: string | null | undefined): string | null {
  if (!path) return null;
  const match = /^\/(?:courses|learn)\/([a-z0-9][a-z0-9-]{0,120})(?:[/?#]|$)/i.exec(path);
  return match?.[1]?.toLowerCase() ?? null;
}

/** The Set-Cookie string for document.cookie. `secure` on https. */
export function returnToCookie(path: string, secure: boolean): string {
  return `${RETURN_TO_COOKIE}=${encodeURIComponent(path)}; Path=/; Max-Age=${RETURN_TO_MAX_AGE}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

/** Expires the cookie from the browser. */
export function clearReturnToCookie(): string {
  return `${RETURN_TO_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}

/** Reads the cookie value (already URL-decoded by Next's cookie store or not) and sanitizes it. */
export function readReturnToCookie(value: string | null | undefined): string | null {
  if (!value) return null;
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return null;
  }
  return safeReturnTo(decoded);
}
