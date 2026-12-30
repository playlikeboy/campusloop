import "server-only";

import { eq, type SQL, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { userProfiles } from "@/server/db/schema";
import { AGE_REQUIRED, AGE_UNDER_18, type AgeStatus, ageStatus, birthDateBounds } from "@/lib/dates/age";

/**
 * Server half of src/lib/dates/age.ts: the 18+ check every route in /api/dating and
 * every Campus Match and Secret Crush page runs, and the query filters that
 * keep members under 18 out of what other people see.
 */

const REFUSALS = {
  unknown: {
    code: AGE_REQUIRED,
    error: "Add your birth date to use Campus Match and Secret Crush. They are for people aged 18 and over.",
  },
  minor: {
    code: AGE_UNDER_18,
    error: "Campus Match and Secret Crush are for people aged 18 and over.",
  },
} as const;

/**
 * The member's age status. Callers hold a profile row that may be cached for
 * 30 seconds, so anything but "adult" is read again: the birth date may have
 * been saved a moment ago on another isolate.
 */
export async function currentAgeStatus(profile: { id: string; dob: string | null }): Promise<AgeStatus> {
  const cached = ageStatus(profile.dob);
  if (cached === "adult") return cached;
  const fresh = await getDb().query.userProfiles.findFirst({
    where: eq(userProfiles.id, profile.id),
    columns: { dob: true },
  });
  return ageStatus(fresh?.dob);
}

/** API route guard: a 403 for anyone not known to be 18 or older, or null to carry on. */
export async function requireAdult(profile: { id: string; dob: string | null }): Promise<NextResponse | null> {
  const status = await currentAgeStatus(profile);
  if (status === "adult") return null;
  return NextResponse.json(REFUSALS[status], { status: 403 });
}

const hasIsoBirthDate = sql`btrim(${userProfiles.dob}) ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'`;

/** Query filter on `user_profiles`: 18 or older. A missing or malformed date does not pass. */
export function isAdultSql(now: Date = new Date()): SQL {
  const { tooOld, adultCutoff } = birthDateBounds(now);
  return sql`(${hasIsoBirthDate} and btrim(${userProfiles.dob}) > ${tooOld} and btrim(${userProfiles.dob}) <= ${adultCutoff})`;
}

/** Query filter on `user_profiles`: everyone except members known to be under 18. */
export function isNotMinorSql(now: Date = new Date()): SQL {
  const { adultCutoff, today } = birthDateBounds(now);
  return sql`not coalesce(${hasIsoBirthDate} and btrim(${userProfiles.dob}) > ${adultCutoff} and btrim(${userProfiles.dob}) <= ${today}, false)`;
}
