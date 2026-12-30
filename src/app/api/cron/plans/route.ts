import { type NextRequest, NextResponse } from "next/server";
import { expireStaleOrders, runPlanSweep } from "@/server/plans/server";
import { timingSafeCompare } from "@/server/security/timing";

export const dynamic = "force-dynamic";

/**
 * Hourly (src/lib/cron/schedule.ts): Plus / Pro expiry reminders 3 days and
 * 1 day out, monthly streak freezes for active passes, and abandoned checkout
 * rows marked FAILED. Each step is once-only, so extra runs are harmless.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || !timingSafeCompare(token, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await runPlanSweep();
    await expireStaleOrders();
    return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[cron/plans] failed:", error);
    return NextResponse.json({ error: "Plan sweep failed" }, { status: 500 });
  }
}
