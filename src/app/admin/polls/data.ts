import { desc } from "drizzle-orm";
import { getDb } from "@/server/db";
import { pollResults } from "@/server/db/schema";
import { appPollCounts } from "@/server/polls/scheduler";
import { buildPollReport, type PollRunRow } from "@/server/polls/report";

/** All poll runs, with live counts for open app polls. */
export async function loadPollReport() {
  const runs = await getDb().select().from(pollResults).orderBy(desc(pollResults.postedAt)).limit(500);
  const rows: PollRunRow[] = await Promise.all(
    runs.map(async (r) => {
      if (r.platform === "app" && !r.closedAt && r.postId) {
        const live = await appPollCounts(r.postId);
        return { ...r, optionCounts: live.counts, totalVoters: live.total };
      }
      return r;
    })
  );
  return buildPollReport(rows);
}
