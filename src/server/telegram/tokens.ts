/**
 * One-time "Connect Telegram" tokens: 32 random bytes, base64url (43 chars),
 * sent as t.me/campusloopbot?start=link_<token>. Only the sha-256 hash is stored.
 * Web Crypto only, so this runs on Workers.
 */

export const LINK_TOKEN_TTL_MS = 15 * 60 * 1000;
export const LINK_START_PREFIX = "link_";
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function base64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function generateLinkToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64url(bytes);
}

export function isWellFormedToken(token: string): boolean {
  return TOKEN_PATTERN.test(token);
}

export async function hashLinkToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function linkDeepLink(token: string, botUsername = "campusloopbot"): string {
  return `https://t.me/${botUsername}?start=${LINK_START_PREFIX}${token}`;
}

export type TokenState = "ok" | "missing" | "used" | "expired";

export function tokenState(row: { expiresAt: Date; usedAt: Date | null } | null | undefined, now = new Date()): TokenState {
  if (!row) return "missing";
  if (row.usedAt) return "used";
  if (row.expiresAt.getTime() <= now.getTime()) return "expired";
  return "ok";
}
