import "server-only";

import { and, count, eq, gt } from "drizzle-orm";
import { getDb } from "@/server/db";
import { userProfiles } from "@/server/db/schema";
import { runInBackground } from "@/server/platform/background";
import { CAMPUS_ACTIVE_DAYS, isCampusOpen } from "./campus-unlock";
import { IsolateCache } from "@/server/platform/isolate-cache";
import { getRedis } from "@/server/platform/redis";
import { VIEWER_INSTITUTION_SLUG } from "@/server/auth/viewer";

const DAY_MS = 24 * 60 * 60 * 1000;
const RECOUNT_AFTER_MS = 60 * 60 * 1000;
/** After a failure or a slow answer the campus stays closed this long before the next try. */
const RETRY_AFTER_MS = 5 * 60 * 1000;
/** The longest a page may wait for the answer. */
const WAIT_MS = 200;
/** A college nobody opened for this long starts closed again. */
const STATE_TTL_SECONDS = 30 * 24 * 60 * 60;

interface CampusState {
  open: boolean;
  countedAt: number;
}

// Module scope: shared by every request this Worker isolate serves.
const answers = new IsolateCache<boolean>(RECOUNT_AFTER_MS, 1000);
const failures = new IsolateCache<true>(RETRY_AFTER_MS, 1000);

const stateKey = (institutionId: string) => `campus:unlock:${institutionId}`;

/** Members of one college seen in the last week. Seeded, AI, suspended and banned accounts are left out. */
async function countActiveMembers(institutionId: string, now: number): Promise<number> {
  const [row] = await getDb()
    .select({ n: count() })
    .from(userProfiles)
    .where(
      and(
        eq(userProfiles.institutionId, institutionId),
        eq(userProfiles.isSeeded, false),
        eq(userProfiles.isAi, false),
        eq(userProfiles.status, "ACTIVE"),
        gt(userProfiles.lastSeenAt, new Date(now - CAMPUS_ACTIVE_DAYS * DAY_MS))
      )
    );
  return Number(row?.n ?? 0);
}

/**
 * Redis holds the last state for all isolates: it spares them the count for an
 * hour, and it is how the rule knows a campus was open. Without Redis every
 * campus is judged as closed, so it needs the full number each time.
 */
async function refreshCampus(institutionId: string): Promise<boolean> {
  const now = Date.now();
  const redis = getRedis();
  const saved = (await redis?.get<CampusState>(stateKey(institutionId))) ?? null;
  if (saved && now - saved.countedAt < RECOUNT_AFTER_MS) return saved.open;

  const open = isCampusOpen(await countActiveMembers(institutionId, now), saved?.open ?? false);
  const next: CampusState = { open, countedAt: now };
  await redis?.set(stateKey(institutionId), next, { ex: STATE_TTL_SECONDS });
  return open;
}

/**
 * Do the campus features show for this college? Runs on every signed-in page,
 * so it never throws, waits 200 ms at most and answers "no" when it cannot
 * tell. A slow count still finishes in the background for the next page.
 */
export async function getCampusOpen(
  institution: { id: string; slug: string; source: string } | null | undefined
): Promise<boolean> {
  // The preview hub collects members who have no college. It is not a campus.
  if (!institution || institution.slug === VIEWER_INSTITUTION_SLUG || institution.source === "system")
    return false;
  const { id } = institution;

  const known = answers.get(id);
  if (known !== undefined) return known;
  if (failures.get(id)) return false;

  const refresh = refreshCampus(id).then(
    (open) => {
      answers.set(id, open);
      failures.delete(id);
      return open;
    },
    (error) => {
      console.warn("[campus-unlock] Count failed, campus stays closed:", error);
      failures.set(id, true);
      return false;
    }
  );

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"slow">((resolve) => {
    timer = setTimeout(() => resolve("slow"), WAIT_MS);
  });
  const result = await Promise.race([refresh, timeout]);
  clearTimeout(timer);
  if (result !== "slow") return result;

  failures.set(id, true);
  runInBackground(refresh, "campus unlock");
  return false;
}

/** Test hook. */
export function clearCampusCacheForTests(): void {
  answers.clear();
  failures.clear();
}
