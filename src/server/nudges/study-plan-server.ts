import "server-only";

import { and, eq, inArray, lt, or, sql } from "drizzle-orm";
import type { getDb } from "@/server/db";
import { nudgeSends } from "@/server/db/schema/nudges";
import { STUDY_PLAN_KEY } from "@/lib/nudges/course-templates";
import { istDayStart, istInfo, type NudgeChannel } from "@/lib/nudges/engine";
import { getNudgeSettings } from "./settings";
import { loadCandidatesByIds, loadNudgeStats, needsFor } from "./stats";
import { type StudyPlanDays, studyPlanTime } from "@/lib/nudges/study-plan";

type Db = ReturnType<typeof getDb>;

export type StudyPlanResult = { ok: true; at: Date; channel: NudgeChannel } | { ok: false };

/** Email first: almost nobody has push. Null when we could not deliver, so nobody is promised a reminder. */
async function reachableChannel(db: Db, profileId: string, now: Date): Promise<NudgeChannel | null> {
  const settings = await getNudgeSettings(db);
  if (settings.disabledTemplates.includes(STUDY_PLAN_KEY) || settings.paused[STUDY_PLAN_KEY]) return null;
  const rows = await loadCandidatesByIds(db, [profileId]);
  const { stats } = await loadNudgeStats(db, rows, { now, needs: needsFor([]) });
  const member = stats.get(profileId);
  if (member?.emailable && settings.emailEnabled) return "email";
  return member?.pushable && member.remindersEnabled ? "push" : null;
}

/** Saves the member's choice. A newer choice replaces the one still waiting. */
export async function scheduleStudyReminder(
  db: Db,
  profileId: string,
  days: StudyPlanDays,
  now = new Date()
): Promise<StudyPlanResult> {
  const channel = await reachableChannel(db, profileId, now);
  if (!channel) return { ok: false };
  const due = studyPlanTime(now, days);
  const mine = and(eq(nudgeSends.profileId, profileId), eq(nudgeSends.templateKey, STUDY_PLAN_KEY));

  await db
    .insert(nudgeSends)
    .values({
      profileId,
      templateKey: STUDY_PLAN_KEY,
      channel,
      source: "member",
      status: "SCHEDULED",
      localDate: due.localDate,
      sendHour: due.hour,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [nudgeSends.profileId, nudgeSends.templateKey, nudgeSends.channel, nudgeSends.localDate],
      set: { status: "SCHEDULED", sendHour: due.hour, error: null, updatedAt: now },
      setWhere: inArray(nudgeSends.status, ["SCHEDULED", "SKIPPED"]),
    });
  // Only older choices, so two requests at once cannot replace each other.
  await db
    .update(nudgeSends)
    .set({ status: "SKIPPED", error: "Replaced by a newer choice" })
    .where(
      and(
        mine,
        eq(nudgeSends.status, "SCHEDULED"),
        lt(nudgeSends.updatedAt, now),
        or(sql`${nudgeSends.localDate} <> ${due.localDate}`, sql`${nudgeSends.channel} <> ${channel}`)
      )
    );
  return { ok: true, at: due.at, channel };
}

/**
 * Moves due choices into the send queue. Members who already studied that day are
 * skipped. The hour after booking does not count: that is the same sitting.
 */
export async function releaseStudyReminders(db: Db, now: Date): Promise<void> {
  const ist = istInfo(now);
  const today = istDayStart(now).toISOString();
  const studying = sql`exists (
    select 1 from course_enrollments e where e.profile_id = n.profile_id 
      and e.updated_at > greatest(${today}::timestamptz, n.updated_at + interval '1 hour')
  )`;
  await db.execute(sql`
    update nudge_sends n set
      status = case when ${studying} then 'SKIPPED' else 'QUEUED' end,
      error = case when ${studying} then 'Already studying' end,
      updated_at = now()
    where n.status = 'SCHEDULED' and n.template_key = ${STUDY_PLAN_KEY}
      and (n.local_date < ${ist.date} or (n.local_date = ${ist.date} and n.send_hour <= ${ist.hour}))
  `);
}
