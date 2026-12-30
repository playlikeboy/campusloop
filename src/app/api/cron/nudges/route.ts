import { type NextRequest, NextResponse } from "next/server";
import { drainNudgeQueue, runAutopilot } from "@/server/nudges/run";
import { timingSafeCompare } from "@/server/security/timing";

export const dynamic = "force-dynamic";

/**
 * Nudges: the autopilot pass and the manual-send queue drain. Called every
 * 30 minutes by .github/workflows/engagement-cron.yml with
 * `Authorization: Bearer $CRON_SECRET`. The autopilot pass runs at most once
 * every 50 minutes (a run lock in platform_settings), so it is hourly.
 *
 * Query:
 * - `dryRun=1` returns what the autopilot would send. Nothing is written or sent.
 *   `at=<ISO time>` checks a dry run against another moment.
 * - `mode=autopilot|drain|all` (default all).
 * - `force=1` skips the hourly lock (still honours the kill switch and every cap).
 *
 * The autopilot does nothing until platform_settings.nudges_autopilot is "on"
 * (Admin -> Nudges). NUDGES_ENABLED=false pauses everything, queue included.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || !timingSafeCompare(token, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (process.env.NUDGES_ENABLED === "false") {
    return NextResponse.json({ ok: true, paused: true }, { headers: { "Cache-Control": "no-store" } });
  }

  const params = req.nextUrl.searchParams;
  const flag = (name: string) => params.get(name) === "1" || params.get(name) === "true";
  const dryRun = flag("dryRun");
  const force = flag("force");
  const mode = params.get("mode") ?? "all";
  const at = dryRun ? params.get("at") : null;
  const now = at && !Number.isNaN(Date.parse(at)) ? new Date(at) : new Date();

  try {
    const autopilot = mode === "drain" ? null : await runAutopilot({ now, dryRun, force });
    const queue = mode === "autopilot" || dryRun ? null : await drainNudgeQueue({ now });
    const ok = (autopilot?.ok ?? true) && (queue?.ok ?? true);
    return NextResponse.json(
      {
        ok,
        autopilot: autopilot
          ? { ...autopilot, planned: dryRun ? autopilot.planned : undefined }
          : undefined,
        queue: queue ?? undefined,
      },
      { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[cron/nudges] failed:", error);
    return NextResponse.json({ error: "Nudges run failed" }, { status: 500 });
  }
}
