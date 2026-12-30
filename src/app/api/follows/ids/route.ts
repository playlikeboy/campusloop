import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { follows } from "@/server/db/schema";
import { requireProfile } from "@/server/auth/require-profile";

export const dynamic = "force-dynamic";

/** Enough for any real account; post cards past the cap just start at "Follow". */
const FOLLOWING_IDS_CAP = 5000;

/**
 * Profile ids the viewer follows. Post cards read this once per session (one
 * shared SWR key) to show "Following" on people the viewer already follows.
 */
export async function GET() {
  const auth = await requireProfile();
  if (!auth.ok) return auth.response;
  const rows = await getDb()
    .select({ id: follows.followingId })
    .from(follows)
    .where(eq(follows.followerId, auth.profile.id))
    .orderBy(desc(follows.createdAt))
    .limit(FOLLOWING_IDS_CAP);
  return NextResponse.json(
    { ids: rows.map((r) => r.id) },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
