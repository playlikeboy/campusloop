import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { NUDGE_COMMENTS } from "@/lib/invite-loop/rules";
import { requireProfile } from "@/server/auth/require-profile";

export const dynamic = "force-dynamic";

/**
 * GET /api/invites/moment: the member's most recent post from the last 3 days
 * that has 3+ comments from other people, for the "People are loving this.
 * Bring your friends?" nudge. Anonymous posts and confessions are left out.
 */
export async function GET() {
  const auth = await requireProfile();
  if (!auth.ok) return auth.response;
  try {
    const res = await getDb().execute(sql`
      select p.id from posts p
      where p.author_id = ${auth.profile.id} and p.status = 'PUBLISHED' and p.is_anonymous = false
        and p.type <> 'CONFESSION' and p.created_at > now() - interval '3 days'
        and (select count(*) from comments c
              where c.post_id = p.id and c.author_id <> ${auth.profile.id} and c.status <> 'DELETED') >= ${NUDGE_COMMENTS}
      order by p.created_at desc
      limit 1
    `);
    const rows = (Array.isArray(res) ? res : ((res as { rows?: unknown[] }).rows ?? [])) as { id: string }[];
    return NextResponse.json({ postId: rows[0]?.id ?? null }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET /api/invites/moment failed:", error);
    return NextResponse.json({ postId: null });
  }
}
