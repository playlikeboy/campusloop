import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { userProfiles } from "@/server/db/schema";
import {
  clampLeaderboardLimit,
  getInviteLeaderboard,
  inviteBoardsFor,
  parseLeaderboardScope,
} from "@/server/referrals/leaderboard";
import { getCachedAuthUser } from "@/server/platform/server-cache";

export const dynamic = "force-dynamic";

/** GET /api/invites/leaderboard?scope=campus|country|all&limit=25 */
export async function GET(request: Request) {
  try {
    const user = await getCachedAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const scope = parseLeaderboardScope(searchParams.get("scope"));
    const limit = clampLeaderboardLimit(searchParams.get("limit"));

    const profile = await getDb().query.userProfiles.findFirst({
      where: eq(userProfiles.userId, user.id),
      columns: { id: true, username: true, referralCount: true },
      with: { institution: { columns: { id: true, slug: true, country: true, countryCode: true } } },
    });
    if (!profile) return NextResponse.json({ error: "Profile not found" }, { status: 404 });

    const boards = inviteBoardsFor(profile.institution);
    const leaders = await getInviteLeaderboard(
      scope === "campus"
        ? { scope, institutionId: boards.institutionId, limit }
        : scope === "country"
          ? { scope, countryCode: boards.country?.code ?? null, limit }
          : { scope, limit }
    );

    return NextResponse.json({
      scope,
      leaders,
      hasCollege: boards.institutionId !== null,
      country: boards.country,
      me: { username: profile.username, invites: profile.referralCount },
    });
  } catch (error) {
    console.error("GET /api/invites/leaderboard error:", error);
    return NextResponse.json({ error: "Could not load the leaderboard." }, { status: 500 });
  }
}
