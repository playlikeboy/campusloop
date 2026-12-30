import { type NextRequest, NextResponse } from "next/server";
import { runInBackground } from "@/server/platform/background";
import { logInviteClick } from "@/server/referrals/clicks";
import { buildJoinTarget, cleanInviteCode, INVITE_COOKIE, inviteCookieOptions } from "@/lib/referrals/invite";

export const dynamic = "force-dynamic";

/**
 * Invite link entry point: `/join?invite=<username>`.
 * A route handler, because a cookie cannot be set while rendering a page.
 * Every invite click is logged, so /admin/links can show clicks per member.
 */
export function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const inviter = cleanInviteCode(params.get("invite") ?? params.get("ref"));

  const response = NextResponse.redirect(new URL(buildJoinTarget(params), request.url), 307);
  if (inviter) {
    response.cookies.set(INVITE_COOKIE, inviter, inviteCookieOptions(process.env.NODE_ENV === "production"));
    // Link previews (WhatsApp, Slack) fetch the URL too; HEAD and bots are not clicks.
    if (!/bot|crawler|spider|preview|headless|facebookexternalhit|whatsapp|slack|telegram/i.test(request.headers.get("user-agent") ?? "")) {
      runInBackground(logInviteClick(inviter, request.headers), "invite click");
    }
  }
  response.headers.set("X-Robots-Tag", "noindex");
  return response;
}
