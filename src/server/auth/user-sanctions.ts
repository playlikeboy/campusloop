import "server-only";

import { eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { userProfiles } from "@/server/db/schema";
import { userSanctions } from "@/server/db/schema/admin";
import { OFFICIAL_USERNAME } from "@/lib/invite-loop/rules";
import { invalidateProfileCache } from "@/server/platform/server-cache";

/**
 * Enforcement side of admin bans, suspensions and the shadow limit.
 *
 * - BANNED: blocked from every authenticated API route (requireProfile).
 * - SUSPENDED: blocked until user_sanctions.suspended_until; the first request
 *   after that time lifts the suspension and lets the member back in.
 *   A suspension with no end date lasts until an admin lifts it.
 * - Shadow limit: the member can still use the app, but every new post waits
 *   in the admin review queue (shouldHoldMemberPost in src/server/auth/trust-server.ts).
 */

export type AccessDecision =
  | { ok: true }
  | { ok: false; status: "BANNED" | "SUSPENDED"; until: Date | null; message: string };

/** Pure rule, unit-tested: may this member act right now? */
export function decideAccess(
  status: string | null | undefined,
  suspendedUntil: Date | null | undefined,
  now: Date = new Date()
): AccessDecision & { liftSuspension?: boolean } {
  if (status === "BANNED") {
    return { ok: false, status: "BANNED", until: null, message: "This account has been banned." };
  }
  if (status === "SUSPENDED") {
    if (suspendedUntil && suspendedUntil.getTime() <= now.getTime()) return { ok: true, liftSuspension: true };
    return {
      ok: false,
      status: "SUSPENDED",
      until: suspendedUntil ?? null,
      message: suspendedUntil
        ? `This account is suspended until ${suspendedUntil.toISOString().slice(0, 16).replace("T", " ")} UTC.`
        : "This account is suspended.",
    };
  }
  return { ok: true };
}

/**
 * Pure rule, unit-tested: a banned member has no public page. The official
 * account keeps its page, because polls and welcome posts go out under it.
 */
export function hasPublicPage(profile: { username: string; status: string }): boolean {
  return profile.status !== "BANNED" || profile.username === OFFICIAL_USERNAME;
}

/**
 * For server actions, which load the profile themselves: throws when a banned
 * or suspended member calls one. API routes use requireProfile instead.
 */
export async function assertNotSanctioned(profile: { id: string; userId: string; status: string }): Promise<void> {
  const access = await checkProfileAccess(profile);
  if (!access.ok) throw new Error(access.message);
}

/**
 * Check a non-ACTIVE profile. ACTIVE profiles never reach the database here,
 * so the cost is paid only by banned or suspended members.
 */
export async function checkProfileAccess(profile: {
  id: string;
  userId: string;
  status: string;
}): Promise<AccessDecision> {
  if (profile.status === "ACTIVE") return { ok: true };
  let until: Date | null = null;
  if (profile.status === "SUSPENDED") {
    try {
      const [row] = await getDb()
        .select({ until: userSanctions.suspendedUntil })
        .from(userSanctions)
        .where(eq(userSanctions.profileId, profile.id))
        .limit(1);
      until = row?.until ?? null;
    } catch {
      until = null;
    }
  }
  const decision = decideAccess(profile.status, until);
  if (decision.ok && "liftSuspension" in decision && decision.liftSuspension) {
    try {
      const db = getDb();
      await db.update(userProfiles).set({ status: "ACTIVE", updatedAt: new Date() }).where(eq(userProfiles.id, profile.id));
      await db.update(userSanctions).set({ suspendedUntil: null, updatedAt: new Date() }).where(eq(userSanctions.profileId, profile.id));
      invalidateProfileCache(profile.userId);
    } catch (error) {
      console.error("[sanctions] could not lift an expired suspension", error);
    }
    return { ok: true };
  }
  return decision.ok ? { ok: true } : decision;
}

/** True when an admin has shadow-limited this member. */
export async function isShadowLimited(profileId: string): Promise<boolean> {
  try {
    const [row] = await getDb()
      .select({ s: userSanctions.shadowLimited })
      .from(userSanctions)
      .where(eq(userSanctions.profileId, profileId))
      .limit(1);
    return Boolean(row?.s);
  } catch {
    return false;
  }
}
