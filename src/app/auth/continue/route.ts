import { type NextRequest, NextResponse } from "next/server";
import { readReturnToCookie, RETURN_TO_COOKIE } from "@/lib/account/return-to";

/**
 * Where the auth SDK lands someone after sign-in. If the sign-in page stored a
 * return path (cl_return_to), go there and clear it; otherwise open the feed.
 * The feed layout still sends anyone without a finished profile to /onboarding.
 */
export function GET(req: NextRequest) {
  const target = readReturnToCookie(req.cookies.get(RETURN_TO_COOKIE)?.value) ?? "/feeds";
  const res = NextResponse.redirect(new URL(target, req.nextUrl.origin));
  res.cookies.delete(RETURN_TO_COOKIE);
  res.headers.set("cache-control", "no-store");
  return res;
}
