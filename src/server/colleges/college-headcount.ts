"use server";

import { and, count, eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { institutions, userProfiles } from "@/server/db/schema";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { FOUNDING_CAMPUS_GOAL, isFoundingCampus } from "@/lib/colleges/college-prompt";
import { VIEWER_INSTITUTION_SLUG } from "@/server/auth/viewer";

/** Real members only: no seeded demo profiles, no AI accounts, active accounts. */
async function countRealMembers(institutionId: string): Promise<number> {
  const [row] = await getDb()
    .select({ n: count() })
    .from(userProfiles)
    .where(
      and(
        eq(userProfiles.institutionId, institutionId),
        eq(userProfiles.isSeeded, false),
        eq(userProfiles.isAi, false),
        eq(userProfiles.status, "ACTIVE")
      )
    );
  return Number(row?.n ?? 0);
}

async function realCollege(institutionId: string) {
  if (typeof institutionId !== "string" || !institutionId || institutionId.length > 80) return null;
  const [inst] = await getDb()
    .select({ id: institutions.id, name: institutions.name, slug: institutions.slug, source: institutions.source })
    .from(institutions)
    .where(eq(institutions.id, institutionId))
    .limit(1);
  if (!inst || inst.slug === VIEWER_INSTITUTION_SLUG || inst.source === "system") return null;
  return inst;
}

/** Real members at a college, for "38 students from BIT Mesra are here". Null when signed out or zero. */
export async function getCollegeHeadcount(institutionId: string): Promise<{ count: number; name: string } | null> {
  if (!(await hexclaveServerApp.getUser())) return null;
  const inst = await realCollege(institutionId);
  if (!inst) return null;
  const n = await countRealMembers(inst.id);
  return n > 0 ? { count: n, name: inst.name } : null;
}

export interface FoundingStatus {
  collegeName: string;
  /** Real members at the college, the student included. */
  count: number;
  goal: number;
}

/** Set when the signed-in member's college has only 1 or 2 real members. */
export async function getFoundingStatus(): Promise<FoundingStatus | null> {
  const user = await hexclaveServerApp.getUser();
  if (!user) return null;
  const profile = await getDb().query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
    columns: { institutionId: true },
  });
  if (!profile?.institutionId) return null;
  const inst = await realCollege(profile.institutionId);
  if (!inst) return null;
  const n = await countRealMembers(inst.id);
  return isFoundingCampus(n) ? { collegeName: inst.name, count: n, goal: FOUNDING_CAMPUS_GOAL } : null;
}
