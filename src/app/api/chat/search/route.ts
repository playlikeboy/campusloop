import { PUBLIC_PROFILE_COLUMNS } from "@/server/social/profile-columns";
import { and, eq, ilike, ne, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { userProfiles } from "@/server/db/schema";
import { getCachedAuthUser } from "@/server/platform/server-cache";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await getCachedAuthUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const query = searchParams.get("q");

    if (!query || query.trim().length === 0) {
      return NextResponse.json([]);
    }

    const db = getDb();
    const profile = await db.query.userProfiles.findFirst({
      where: eq(userProfiles.userId, user.id),
    });

    if (!profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 403 });
    }

    // Search users matching display name or username
    const matches = await db.query.userProfiles.findMany({
      where: and(
        ne(userProfiles.id, profile.id), // Exclude self
        or(ilike(userProfiles.displayName, `%${query}%`), ilike(userProfiles.username, `%${query}%`))
      ),
      limit: 10,
      columns: PUBLIC_PROFILE_COLUMNS,
    });

    return NextResponse.json(matches);
  } catch (error) {
    console.error("Error searching users for chat:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
