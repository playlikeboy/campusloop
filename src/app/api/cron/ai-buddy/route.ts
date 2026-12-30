import { type NextRequest, NextResponse } from "next/server";
import { runAiBuddyCron } from "@/server/ai-buddy/run";
import { sweepInviteLoop } from "@/server/invite-loop/sweep";
import { sweepNewcomerPosts } from "@/server/newcomer-help/sweep";
import { timingSafeCompare } from "@/server/security/timing";
import { sweepWelcomePosts } from "@/server/welcome-dms/posts";
import { sweepWelcomeDms } from "@/server/welcome-dms/send";

export const dynamic = "force-dynamic";

/**
 * Welcome DMs from @campusloop and @sh20raj (src/lib/welcome-dms), newcomer
 * help pings (src/lib/newcomer-help), invite applause, connector badges,
 * college milestones and the weekly shoutout (src/lib/invite-loop), then the
 * AI personas' timed work (welcome DMs, first-post comments, persona posts,
 * thread replies), called every 10 minutes by .github/workflows/ai-buddy-cron.yml
 * with `Authorization: Bearer $CRON_SECRET`.
 *
 * `?dryRun=1` lists what would happen without calling a model or writing anything.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || !timingSafeCompare(token, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const dryRunParam = req.nextUrl.searchParams.get("dryRun");
  const dryRun = dryRunParam === "1" || dryRunParam === "true";
  // Welcome DMs from @campusloop and @sh20raj use no model, so they run even
  // while the AI personas are paused, and a failure here never stops the rest.
  const welcomeDms = await sweepWelcomeDms({ dryRun }).catch((error) => {
    console.error("[cron/ai-buddy] welcome DMs failed:", error);
    return { error: true };
  });
  const welcomePosts = await sweepWelcomePosts({ dryRun }).catch((error) => {
    console.error("[cron/ai-buddy] welcome posts failed:", error);
    return { error: true };
  });
  // Applause when an invite works, connector badges, milestones, weekly shoutout.
  const inviteLoop = await sweepInviteLoop({ dryRun }).catch((error) => {
    console.error("[cron/ai-buddy] invite loop failed:", error);
    return { error: true };
  });
  // Newcomers' first posts with no reply yet: ping a few active classmates.
  const newcomerHelp = await sweepNewcomerPosts({ dryRun }).catch((error) => {
    console.error("[cron/ai-buddy] newcomer help failed:", error);
    return { error: true };
  });
  try {
    const result = await runAiBuddyCron({ dryRun });
    return NextResponse.json({ ...result, welcomeDms, welcomePosts, inviteLoop, newcomerHelp }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[cron/ai-buddy] failed:", error);
    return NextResponse.json({ error: "AI buddy run failed" }, { status: 500 });
  }
}
