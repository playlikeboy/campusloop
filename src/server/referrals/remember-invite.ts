import type { NextRequest, NextResponse } from "next/server";
import { cleanInviteCode, INVITE_COOKIE, inviteCookieOptions } from "@/lib/referrals/invite";

/**
 * `?invite=<username>` on any page (e.g. /sign-up?invite=riya, which /join
 * links to) sets the invite cookie. That keeps the invite when the cookie from
 * /join was set in another browser: an in-app browser where Google sign-in is
 * blocked and the visitor copied the link into Chrome.
 */
export function rememberInvite(req: NextRequest, res: NextResponse): void {
  if (req.method !== "GET" || req.nextUrl.pathname.startsWith("/api/")) return;
  const invite = cleanInviteCode(req.nextUrl.searchParams.get("invite"));
  if (!invite || req.cookies.get(INVITE_COOKIE)?.value === invite) return;
  res.cookies.set(INVITE_COOKIE, invite, inviteCookieOptions(req.nextUrl.protocol === "https:"));
}
