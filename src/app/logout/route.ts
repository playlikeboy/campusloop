import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { sanitizeReturnTo } from "@/lib/auth-redirect";
import { INVITE_COOKIE, REF_COOKIE } from "@/lib/referrals/invite";

export const dynamic = "force-dynamic";

const AUTH_COOKIE_PATTERNS = [
  "stack",
  "hexclave",
  "session",
  "token",
  "auth",
  "cl_",
  "__host-",
  "refresh",
  "jwt",
];

const KNOWN_COOKIE_NAMES = [
  "hexclave-token",
  "hexclave-refresh-token",
  "hexclave-session",
  "hexclave-user",
  "hexclave-is-https",
  "stack-token",
  "stack-refresh-token",
  "stack-session",
  "stack-user",
  "stack-is-https",
  "cl_token",
  "cl_session",
  "cl_user",
  "cl_session_token",
  "cl_auth_token",
];

/**
 * Not auth state: the invite attribution must survive a sign-out, or a friend
 * who opens an invite link while someone else is signed in on the device loses
 * it on the way to sign-up.
 */
const KEEP_COOKIE_NAMES = new Set([INVITE_COOKIE, REF_COOKIE]);

function isAuthCookie(name: string): boolean {
  const lower = name.toLowerCase();
  if (KEEP_COOKIE_NAMES.has(lower)) return false;
  return (
    KNOWN_COOKIE_NAMES.includes(lower) || AUTH_COOKIE_PATTERNS.some((pattern) => lower.includes(pattern))
  );
}

function clearAllAuthCookies(res: NextResponse, reqCookies: { name: string; value: string }[]) {
  const namesToDelete = new Set<string>();

  for (const c of reqCookies) {
    if (isAuthCookie(c.name)) {
      namesToDelete.add(c.name);
    }
  }

  for (const name of KNOWN_COOKIE_NAMES) {
    namesToDelete.add(name);
  }

  for (const name of namesToDelete) {
    res.cookies.delete(name);
    res.cookies.set(name, "", {
      path: "/",
      maxAge: 0,
      expires: new Date(0),
      sameSite: "lax",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
    });
  }

  res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  res.headers.set("Pragma", "no-cache");
  // Drop the HTTP cache and the service worker's caches for this origin, so
  // pages and API responses from the signed-in session can't be replayed
  // from cache by the next person on a shared device.
  res.headers.set("Clear-Site-Data", '"cache"');
}

export async function GET(req: NextRequest) {
  try {
    const rawReturnTo = req.nextUrl.searchParams.get("returnTo");
    const cleanReturnTo = sanitizeReturnTo(rawReturnTo);
    const dest = cleanReturnTo || "/sign-in?logged_out=1";

    const redirectUrl = new URL(dest.startsWith("/") ? dest : `/${dest}`, req.url);
    const res = NextResponse.redirect(redirectUrl, 303);

    // 1. Delete on server cookieStore
    try {
      const cookieStore = await cookies();
      for (const c of cookieStore.getAll()) {
        if (isAuthCookie(c.name)) {
          cookieStore.delete(c.name);
        }
      }
    } catch {
      // ignore server cookieStore errors in edge runtime
    }

    // 2. Delete on outgoing response headers
    clearAllAuthCookies(res, req.cookies.getAll());

    return res;
  } catch (err) {
    console.error("Logout GET error:", err);
    return NextResponse.redirect(new URL("/sign-in?logged_out=1", req.url), 303);
  }
}

export async function POST(req: NextRequest) {
  try {
    const isJson =
      req.headers.get("accept")?.includes("application/json") ||
      req.headers.get("content-type")?.includes("application/json");

    let res: NextResponse;

    if (isJson) {
      res = NextResponse.json({ success: true, message: "Logged out securely" });
    } else {
      const rawReturnTo = req.nextUrl.searchParams.get("returnTo");
      const cleanReturnTo = sanitizeReturnTo(rawReturnTo);
      const dest = cleanReturnTo || "/sign-in?logged_out=1";
      res = NextResponse.redirect(new URL(dest.startsWith("/") ? dest : `/${dest}`, req.url), 303);
    }

    try {
      const cookieStore = await cookies();
      for (const c of cookieStore.getAll()) {
        if (isAuthCookie(c.name)) {
          cookieStore.delete(c.name);
        }
      }
    } catch {}

    clearAllAuthCookies(res, req.cookies.getAll());

    return res;
  } catch (err) {
    console.error("Logout POST error:", err);
    return NextResponse.json({ success: true, message: "Logged out with fallback" });
  }
}
