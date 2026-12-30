import { NextResponse } from "next/server";
import { pollReportCsv } from "@/server/polls/report";
import { requireAdminProfile } from "@/server/admin/guard";
import { loadPollReport } from "@/server/admin/queries/polls";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireAdminProfile();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const csv = pollReportCsv(await loadPollReport());
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="campusloop-polls-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
