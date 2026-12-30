import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { userProfiles } from "@/server/db/schema";
import { requireAdult } from "@/server/dating/dating-age";
import { requireProfile } from "@/server/auth/require-profile";
import { resolveGenderPreference } from "@/server/dating/dating";
import { requireCapability } from "@/server/auth/trust-server";

export const dynamic = "force-dynamic";

const GENDERS = ["DEFAULT", "MALE", "FEMALE", "ALL"] as const;
const SCOPES = ["GLOBAL", "CAMPUS"] as const;
const SORTS = ["COMPATIBILITY", "RECENT", "POPULAR"] as const;

export type DatingPreferences = {
  gender: (typeof GENDERS)[number];
  scope: (typeof SCOPES)[number];
  sort: (typeof SORTS)[number];
  isEnabled?: boolean;
};

const DEFAULTS: DatingPreferences = {
  gender: "DEFAULT",
  scope: "GLOBAL",
  sort: "COMPATIBILITY",
  isEnabled: true,
};

export async function GET() {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;
    const ageBlocked = await requireAdult(profile);
    if (ageBlocked) return ageBlocked;

    const prefs = { ...DEFAULTS, ...profile.datingPreferences };
    return NextResponse.json({
      preferences: prefs,
      recommendedGender: resolveGenderPreference(profile.gender, null),
    });
  } catch (error) {
    console.error("Error fetching dating preferences:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;
    const ageBlocked = await requireAdult(profile);
    if (ageBlocked) return ageBlocked;

    const db = getDb();

    const capabilityBlocked = await requireCapability(profile, "campus_match", { countUsage: false });
    if (capabilityBlocked) return capabilityBlocked;

    const body = (await req.json()) as Partial<DatingPreferences>;
    const current = { ...DEFAULTS, ...profile.datingPreferences };

    const next: DatingPreferences = {
      gender: GENDERS.includes(body.gender as never)
        ? (body.gender as DatingPreferences["gender"])
        : current.gender,
      scope: SCOPES.includes(body.scope as never)
        ? (body.scope as DatingPreferences["scope"])
        : current.scope,
      sort: SORTS.includes(body.sort as never) ? (body.sort as DatingPreferences["sort"]) : current.sort,
      isEnabled: typeof body.isEnabled === "boolean" ? body.isEnabled : (current.isEnabled ?? true),
    };

    await db.update(userProfiles).set({ datingPreferences: next }).where(eq(userProfiles.id, profile.id));

    return NextResponse.json({ preferences: next });
  } catch (error) {
    console.error("Error saving dating preferences:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
