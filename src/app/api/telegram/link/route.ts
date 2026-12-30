import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { telegramLinks, telegramLinkTokens } from "@/server/db/schema";
import { requireProfile } from "@/server/auth/require-profile";
import { generateLinkToken, hashLinkToken, LINK_TOKEN_TTL_MS, linkDeepLink } from "@/server/telegram/tokens";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

async function status(profileId: string) {
  const link = await getDb().query.telegramLinks.findFirst({ where: eq(telegramLinks.profileId, profileId) });
  return link
    ? { linked: true, username: link.telegramUsername, firstName: link.firstName, dmAlerts: link.dmAlerts, inGroup: link.inGroup }
    : { linked: false };
}

/** The signed-in member's Telegram link. */
export async function GET() {
  const auth = await requireProfile({ profileStatus: 403 });
  if (!auth.ok) return auth.response;
  try {
    return NextResponse.json(await status(auth.profile.id), { headers: NO_STORE });
  } catch {
    // Table not created yet: report "not linked" rather than breaking Settings.
    return NextResponse.json({ linked: false }, { headers: NO_STORE });
  }
}

/** Makes a one-time token (15 min) and returns the t.me deep link that finishes linking in the bot. */
export async function POST() {
  const auth = await requireProfile({ profileStatus: 403 });
  if (!auth.ok) return auth.response;
  const token = generateLinkToken();
  await getDb()
    .insert(telegramLinkTokens)
    .values({
      tokenHash: await hashLinkToken(token),
      profileId: auth.profile.id,
      expiresAt: new Date(Date.now() + LINK_TOKEN_TTL_MS),
    });
  return NextResponse.json({ url: linkDeepLink(token) }, { headers: NO_STORE });
}

/** Body: { dmAlerts: boolean }. */
export async function PATCH(req: Request) {
  const auth = await requireProfile({ profileStatus: 403 });
  if (!auth.ok) return auth.response;
  const body = (await req.json().catch(() => ({}))) as { dmAlerts?: unknown };
  if (typeof body.dmAlerts !== "boolean") return NextResponse.json({ error: "dmAlerts must be true or false" }, { status: 400 });
  await getDb().update(telegramLinks).set({ dmAlerts: body.dmAlerts }).where(eq(telegramLinks.profileId, auth.profile.id));
  return NextResponse.json(await status(auth.profile.id), { headers: NO_STORE });
}

/** Disconnects Telegram. Loop Points already earned stay. */
export async function DELETE() {
  const auth = await requireProfile({ profileStatus: 403 });
  if (!auth.ok) return auth.response;
  await getDb().delete(telegramLinks).where(eq(telegramLinks.profileId, auth.profile.id));
  return NextResponse.json({ linked: false }, { headers: NO_STORE });
}
