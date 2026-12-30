import { eq, isNotNull, sql } from "drizzle-orm";
import type { Metadata } from "next";
import { Badge } from "@/ui/badge";
import { institutions, userProfiles } from "@/server/db/schema";
import { getLearnedSummary, getNudgeResults, type LearnedSummary, type VariantResult } from "@/server/nudges/analytics";
import { formatClock } from "@/lib/nudges/engine";
import { isMissingNudgeTable } from "@/server/nudges/run";
import { getLastAutopilotRun, getNudgeSettings } from "@/server/nudges/settings";
import { privateMetadata } from "@/lib/seo";
import { AdminPageHeader } from "@/features/admin/components/admin-page-header";
import { resolveAdminSession } from "@/server/admin/guard";
import { NudgesClient } from "@/features/admin/components/nudges/nudges-client";

export const metadata: Metadata = privateMetadata("Nudges");

export const dynamic = "force-dynamic";

const EMPTY_SUMMARY: LearnedSummary = {
  windowDays: 7,
  totalSends: 0,
  returnRate: null,
  bestVariants: [],
  bestSendHours: [],
  activeHours: [],
  queued: 0,
};

/** Turns a failed load into its fallback, and remembers whether a nudge table was missing. */
function createLoadGuard() {
  let migrationMissing = false;
  const guard =
    <T,>(fallback: T) =>
    (error: unknown): T => {
      if (isMissingNudgeTable(error)) migrationMissing = true;
      else console.error("[admin/nudges] load failed:", error);
      return fallback;
    };
  return { guard, isMigrationMissing: () => migrationMissing };
}

export default async function AdminNudgesPage() {
  const { db } = await resolveAdminSession();
  const now = new Date();

  const { guard, isMigrationMissing } = createLoadGuard();

  const [settings, lastRun, results, summary, colleges, branches] = await Promise.all([
    getNudgeSettings(db),
    getLastAutopilotRun(db),
    getNudgeResults(db, now, 30).catch(guard([] as VariantResult[])),
    getLearnedSummary(db, now).catch(guard(EMPTY_SUMMARY)),
    db
      .select({ id: institutions.id, name: institutions.name, students: sql<number>`count(${userProfiles.id})::int` })
      .from(userProfiles)
      .innerJoin(institutions, eq(userProfiles.institutionId, institutions.id))
      .where(eq(userProfiles.isSeeded, false))
      .groupBy(institutions.id, institutions.name)
      .orderBy(sql`count(${userProfiles.id}) desc`)
      .limit(500)
      .catch(guard([] as { id: string; name: string; students: number }[])),
    db
      .select({ branch: sql<string>`lower(trim(${userProfiles.branch}))`, students: sql<number>`count(*)::int` })
      .from(userProfiles)
      .where(isNotNull(userProfiles.branch))
      .groupBy(sql`lower(trim(${userProfiles.branch}))`)
      .orderBy(sql`count(*) desc`)
      .limit(60)
      .catch(guard([] as { branch: string; students: number }[])),
  ]);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Nudges"
        description="Re-engagement pushes and emails. The autopilot picks who, what and when from real activity, inside the caps below. You can also send one by hand."
        badge={
          settings.autopilot ? <Badge variant="success">Autopilot on</Badge> : <Badge variant="neutral">Autopilot off</Badge>
        }
      />
      <NudgesClient
        settings={{
          autopilot: settings.autopilot,
          newMemberAutopilot: settings.newMemberAutopilot,
          pushDailyCap: settings.pushDailyCap,
          emailDailyCap: settings.emailDailyCap,
          quietStart: formatClock(settings.quietStart),
          quietEnd: formatClock(settings.quietEnd),
          emailEnabled: settings.emailEnabled,
          disabledTemplates: settings.disabledTemplates,
          paused: settings.paused,
        }}
        lastRun={lastRun}
        results={results}
        summary={summary}
        colleges={colleges.map((c) => ({ id: c.id, name: c.name, students: Number(c.students) }))}
        branches={branches.filter((b) => b.branch).map((b) => ({ value: b.branch, students: Number(b.students) }))}
        migrationMissing={isMigrationMissing()}
      />
    </div>
  );
}
