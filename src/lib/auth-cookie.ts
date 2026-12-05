/**
 * Client-only hint that a session exists: Hexclave keeps the refresh token in a
 * readable cookie (`hexclave-refresh-<project>`, `__Host-` and legacy `stack-` variants).
 * Lets signed-out pages skip calls that would only return 401. Never a security check.
 *
 * Anonymous sessions do not count. Older SDK analytics created an anonymous
 * auth user (with a refresh cookie) for logged-out visitors; that visitor is
 * not signed in, and treating them as signed in made every public page call
 * /api/profile/me and get a 401. The access-token cookie
 * (`hexclave-access` / `stack-access`, a JSON pair of refresh token and JWT)
 * carries `is_anonymous` in the JWT payload.
 */
const REFRESH_COOKIE = /(?:^|;\s*)(?:__Host-)?(?:hexclave|stack)-refresh/;
const ACCESS_COOKIE = /(?:^|;\s*)(?:hexclave|stack)-access=([^;]*)/;

function decodeBase64Url(part: string): string {
  const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  return atob(padded);
}

/** True when the access-token cookie holds a JWT for an anonymous user. False when absent or unreadable. */
export function isAnonymousAccessCookie(cookieString: string): boolean {
  const match = ACCESS_COOKIE.exec(cookieString);
  if (!match) return false;
  try {
    const pair = JSON.parse(decodeURIComponent(match[1]));
    const jwt = Array.isArray(pair) ? pair[1] : null;
    if (typeof jwt !== "string") return false;
    const payload = JSON.parse(decodeBase64Url(jwt.split(".")[1] ?? ""));
    return payload?.is_anonymous === true;
  } catch {
    return false;
  }
}

/** The check behind `hasAuthCookie`, on a raw `document.cookie` string. */
export function hasSignedInSessionCookie(cookieString: string): boolean {
  if (!REFRESH_COOKIE.test(cookieString)) return false;
  return !isAnonymousAccessCookie(cookieString);
}

export function hasAuthCookie(): boolean {
  if (typeof document === "undefined") return false;
  try {
    return hasSignedInSessionCookie(document.cookie);
  } catch {
    return false;
  }
}
