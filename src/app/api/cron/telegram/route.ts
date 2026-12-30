import { type NextRequest, NextResponse } from "next/server";
import { runPollsTick } from "@/server/polls/scheduler";
import { timingSafeCompare } from "@/server/security/timing";
import { droppedLogsOn, sendAdminLog } from "@/server/telegram/admin-log";
import { formatDigest } from "@/server/telegram/admin-log-format";
import { createTelegramApi } from "@/server/telegram/api";
import { TELEGRAM_GROUP_CHAT_ID } from "@/server/telegram/config";
import { loadDigestStats } from "@/server/telegram/digest";
import { leaderboardMessage } from "@/server/telegram/messages";
import { telegramLeaderboard, telegramPointsAwardedSince } from "@/server/telegram/points";

export const dynamic = "force-dynamic";

/**
 * Telegram jobs, called by .github/workflows/telegram-cron.yml with
 * `Authorization: Bearer $CRON_SECRET` (same pattern as the other crons).
 *
 *   ?task=tick    every 15 min: plan, post and close the scheduled polls.
 *   ?task=digest  daily 09:00 IST: last-24h digest to the Campusloop Logs group,
 *                 plus the weekly Telegram leaderboard in the group on Sundays (IST).
 */
async function handle(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || !timingSafeCompare(token, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const task = req.nextUrl.searchParams.get("task") ?? "tick";
  const headers = { "Cache-Control": "no-store" };

  try {
    if (task === "tick") {
      return NextResponse.json({ ok: true, polls: await runPollsTick() }, { headers });
    }

    if (task === "digest") {
      const now = new Date();
      const since = new Date(now.getTime() - 86_400_000);
      const stats = await loadDigestStats();
      stats.telegramPoints = await telegramPointsAwardedSince(since).catch(() => 0);
      stats.droppedLogs = await droppedLogsOn(since.toISOString().slice(0, 10));
      const istDate = new Date(now.getTime() + 330 * 60_000);
      const sent = await sendAdminLog(formatDigest(stats, istDate.toISOString().slice(0, 10)), { bypassRateLimit: true });

      let leaderboardPosted = false;
      const botToken = process.env.TELEGRAM_BOT_TOKEN;
      if (istDate.getUTCDay() === 0 && botToken) {
        const rows = await telegramLeaderboard();
        if (rows.length > 0) {
          const msg = leaderboardMessage(rows, "Top this week on Telegram");
          // General topic (no thread id) is the group's main topic.
          leaderboardPosted = Boolean(await createTelegramApi(botToken).sendMessage(TELEGRAM_GROUP_CHAT_ID, msg));
        }
      }
      return NextResponse.json({ ok: true, digestSent: sent, leaderboardPosted }, { headers });
    }

    return NextResponse.json({ error: "Unknown task" }, { status: 400 });
  } catch (error) {
    console.error("[cron/telegram] failed:", error);
    return NextResponse.json({ error: "Telegram cron failed" }, { status: 500 });
  }
}

export const POST = handle;
export const GET = handle;
