import { and, eq, ilike, ne, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { userProfiles } from "@/server/db/schema";
import { containsPattern } from "@/server/academics/search-pattern";
import { isAdultSql, requireAdult } from "@/server/dating/dating-age";
import { requireProfile } from "@/server/auth/require-profile";

export const dynamic = "force-dynamic";

const MAX_QUERY_LENGTH = 60;
const MAX_RESULTS = 10;

/**
 * GET /api/dating/crush/search?q= — the people a Secret Crush can be sent to.
 * The chat search lists everyone, so it would offer members under 18 here.
 */
export async function GET(req: Request) {
  try {
    const auth = await requireProfile();
    if (!auth.ok) return auth.response;
    const { profile } = auth;
    const ageBlocked = await requireAdult(profile);
    if (ageBlocked) return ageBlocked;

    const query = (new URL(req.url).searchParams.get("q") ?? "").trim().replace(/^@/, "").slice(0, MAX_QUERY_LENGTH);
    if (!query) return NextResponse.json([]);

    const pattern = containsPattern(query);
    const people = await getDb().query.userProfiles.findMany({
      where: and(
        ne(userProfiles.id, profile.id),
        eq(userProfiles.status, "ACTIVE"),
        eq(userProfiles.isAi, false),
        isAdultSql(),
        or(ilike(userProfiles.displayName, pattern), ilike(userProfiles.username, pattern))
      ),
      columns: { id: true, username: true, displayName: true, avatarUrl: true },
      limit: MAX_RESULTS,
    });
    return NextResponse.json(people);
  } catch (error) {
    console.error("GET /api/dating/crush/search error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
