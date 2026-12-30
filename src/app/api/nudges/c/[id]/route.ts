import { and, eq, isNull } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { nudgeSends } from "@/server/db/schema/nudges";

export const dynamic = "force-dynamic";

/**
 * Tracked nudge link (push tap or email button): records the first click on
 * the nudge_sends row, then redirects to the nudge's in-app URL. The target
 * comes from the row, never from the request, so this is not an open redirect.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let target = "/feeds";
  if (/^[0-9a-f-]{36}$/i.test(id)) {
    try {
      const db = getDb();
      const [row] = await db.select({ url: nudgeSends.url }).from(nudgeSends).where(eq(nudgeSends.id, id)).limit(1);
      if (row?.url?.startsWith("/") && !row.url.startsWith("//")) target = row.url;
      if (row) {
        const now = new Date();
        await db
          .update(nudgeSends)
          .set({ clickedAt: now, updatedAt: now })
          .where(and(eq(nudgeSends.id, id), isNull(nudgeSends.clickedAt)));
      }
    } catch (error) {
      console.error("[nudges] click tracking failed:", error);
    }
  }
  return NextResponse.redirect(new URL(target, req.nextUrl.origin), { status: 302, headers: { "Cache-Control": "no-store" } });
}
