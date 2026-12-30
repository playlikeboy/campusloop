import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { awardPoints } from "@/server/social/gamification-server";
import { ACADEMIC_UPLOAD_DAILY_REWARD_CAP, ACADEMIC_UPLOAD_REWARD } from "@/lib/academics/upload-reward-limits";

export { ACADEMIC_UPLOAD_DAILY_REWARD_CAP, ACADEMIC_UPLOAD_REWARD };

export function isRewardedUploadRank(rank: number): boolean {
  return rank >= 1 && rank <= ACADEMIC_UPLOAD_DAILY_REWARD_CAP;
}

type UploadRef = { id: string; uploaderId: string; createdAt: Date };

/**
 * The upload's position among the uploader's uploads in the 24 hours up to and
 * including it, ordered by (created_at, id). Derived from the stored rows, not
 * from per-worker memory, so parallel requests and other Workers agree on it:
 * exactly the first N uploads of a window are rewarded.
 */
async function uploadRank(resource: UploadRef): Promise<number> {
  // Read the row's own created_at in SQL: a JS Date drops the microseconds
  // Postgres stores, and comparing against it would miscount the row itself.
  const res = await getDb().execute(sql`
    WITH me AS (SELECT id, uploader_id, created_at FROM academic_resources WHERE id = ${resource.id})
    SELECT count(*)::int AS n FROM academic_resources a, me
    WHERE a.uploader_id = me.uploader_id
      AND a.created_at > me.created_at - interval '1 day'
      AND (a.created_at, a.id) <= (me.created_at, me.id)
  `);
  return Number((res.rows?.[0] as { n?: number } | undefined)?.n ?? 0);
}

/** Pays the upload reward through awardPoints when the upload is within the daily cap. */
export async function rewardAcademicUpload(resource: UploadRef): Promise<{ credited: number; rank: number }> {
  const rank = await uploadRank(resource);
  if (!isRewardedUploadRank(rank)) return { credited: 0, rank };
  const result = await awardPoints(resource.uploaderId, ACADEMIC_UPLOAD_REWARD, "UPLOAD_ACADEMIC_NOTE", {
    referenceId: resource.id,
    // The cap above is the real limit; the in-memory cooldown would drop
    // rewards for a student uploading a few files back to back.
    bypassCaps: true,
  });
  return { credited: result.credited ?? 0, rank };
}

/**
 * Takes the reward back when an uploader deletes their own upload within a
 * day of posting it, so upload, delete, re-upload cannot farm points. Call
 * before deleting the row.
 */
export async function revokeAcademicUploadReward(resource: UploadRef): Promise<number> {
  if (Date.now() - resource.createdAt.getTime() > 24 * 60 * 60 * 1000) return 0;
  const rank = await uploadRank(resource);
  if (!isRewardedUploadRank(rank)) return 0;
  await awardPoints(resource.uploaderId, -ACADEMIC_UPLOAD_REWARD, "UPLOAD_ACADEMIC_NOTE_REVOKED", {
    referenceId: resource.id,
    bypassCaps: true,
  });
  return ACADEMIC_UPLOAD_REWARD;
}
