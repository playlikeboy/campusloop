import { getDb } from "@/server/db";
import { linkClicks } from "@/server/db/schema";

/** "mobile" | "tablet" | "desktop" from a User-Agent string. */
export function deviceOf(userAgent: string | null | undefined): string {
  const ua = (userAgent ?? "").toLowerCase();
  if (/ipad|tablet/.test(ua)) return "tablet";
  if (/mobile|android|iphone|ipod|blackberry|iemobile|opera mini/.test(ua)) return "mobile";
  return "desktop";
}

/**
 * Logs one click on a member's invite link (`/join?invite=<username>`) in
 * link_clicks, with the username as the ref code, so /admin/links can show
 * clicks next to credited joins per member. Never throws.
 */
export async function logInviteClick(username: string, headers: Headers): Promise<void> {
  try {
    // cf-connecting-ip is set by Cloudflare and can't be spoofed; x-forwarded-for is client-controlled.
    const ip = headers.get("cf-connecting-ip") || headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
    const userAgent = headers.get("user-agent");
    await getDb()
      .insert(linkClicks)
      .values({
        refCode: username.slice(0, 128),
        ip: ip ? ip.slice(0, 64) : null,
        userAgent: userAgent ? userAgent.slice(0, 500) : null,
        device: deviceOf(userAgent),
        referer: headers.get("referer")?.slice(0, 500) || null,
        country: headers.get("cf-ipcountry") || null,
      });
  } catch (error) {
    console.warn("[invite] click log failed:", error);
  }
}
