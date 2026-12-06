import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { userProfiles } from "@/db/schema";
import { hasPerk } from "@/lib/plans/catalog";
import { isProfileThemeKey } from "@/lib/plans/themes";
import { requireProfile } from "@/lib/require-profile";
import { invalidateProfileCache } from "@/lib/server-cache";

export const dynamic = "force-dynamic";

/** Plus / Pro: set the profile accent theme. Body: { theme: key | null } (null clears it). */
export async function POST(req: Request) {
  const auth = await requireProfile({ profileStatus: 403 });
  if (!auth.ok) return auth.response;
  if (!hasPerk(auth.profile, "profile_themes")) {
    return NextResponse.json({ error: "Profile themes come with Plus.", code: "PLUS_ONLY" }, { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as { theme?: unknown } | null;
  const theme = body?.theme === null ? null : isProfileThemeKey(body?.theme) ? body.theme : undefined;
  if (theme === undefined) return NextResponse.json({ error: "Unknown theme." }, { status: 400 });
  await getDb().update(userProfiles).set({ profileTheme: theme }).where(eq(userProfiles.id, auth.profile.id));
  invalidateProfileCache(auth.user.id);
  return NextResponse.json({ ok: true, theme });
}
