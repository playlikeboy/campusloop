import "server-only";

import { and, eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { follows, userProfiles } from "@/server/db/schema";
import { ageStatus } from "@/lib/dates/age";

/** Said to an adult, in the words a block uses, so it never tells anyone's age. */
const REFUSED = "You can't message this person";
const REFUSED_MINOR = "Until you are 18, you can only start chats and calls with people who follow you back.";

/**
 * Why `me` may not start a chat or a call with `otherId`, or null when they may.
 * Members known to be under 18 and everyone else reach each other only when
 * both follow each other. A missing birth date does not count as under 18.
 * Labelled AI accounts are left out, so Loopy still answers everybody.
 */
export async function minorContactRefusal(
  me: { id: string; dob?: string | null },
  otherId: string
): Promise<string | null> {
  const db = getDb();
  const other = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.id, otherId),
    columns: { dob: true, isAi: true },
  });
  if (!other || other.isAi) return null;

  const iAmMinor = ageStatus(me.dob) === "minor";
  if (!iAmMinor && ageStatus(other.dob) !== "minor") return null;

  const friends = await db.query.follows.findFirst({
    where: and(eq(follows.followerId, me.id), eq(follows.followingId, otherId), eq(follows.isMutual, true)),
    columns: { id: true },
  });
  if (friends) return null;
  return iAmMinor ? REFUSED_MINOR : REFUSED;
}
