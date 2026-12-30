import { type NextRequest, NextResponse } from "next/server";
import { ensureAskSettings } from "@/server/ask/server";
import { getCachedAuthUser, getCachedBareProfile } from "@/server/platform/server-cache";

export const dynamic = "force-dynamic";

/**
 * Where "Get your own anonymous link" lands after sign-up.
 * Signed out: sign up first. Not onboarded: finish onboarding, then come back.
 * Ready: turn the link on and open the inbox.
 */
export async function GET(request: NextRequest) {
  const to = (path: string) => {
    const res = NextResponse.redirect(new URL(path, request.url), 307);
    res.headers.set("X-Robots-Tag", "noindex");
    res.headers.set("Cache-Control", "no-store");
    return res;
  };

  const user = await getCachedAuthUser();
  if (!user) return to("/join?returnTo=/ask/setup");

  const profile = await getCachedBareProfile(user.id);
  if (!profile?.onboardingCompleted) return to("/onboarding?returnTo=/ask/setup");

  await ensureAskSettings(profile.id);
  return to("/ask?new=1");
}
