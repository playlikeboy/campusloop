import { eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { userProfiles } from "@/server/db/schema";
import { validateUsername } from "@/lib/account/validation";
import { getCachedAuthUser } from "@/server/platform/server-cache";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    // Only signed-in users can probe handles, so this cannot be used to
    // enumerate the directory anonymously.
    const user = await getCachedAuthUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const raw = req.nextUrl.searchParams.get("username") || "";
    const candidate = raw.trim().toLowerCase();

    const db = getDb();
    const owner = await db.query.userProfiles.findFirst({
      where: eq(userProfiles.userId, user.id),
      columns: { username: true },
    });
    // Someone editing their profile must not be told their own handle is taken.
    if (owner?.username === candidate) {
      return NextResponse.json({ username: candidate, available: true, isCurrent: true });
    }

    const validation = validateUsername(candidate);
    if (!validation.isValid) {
      return NextResponse.json({ username: candidate, available: false, reason: validation.error });
    }

    const existing = await db.query.userProfiles.findFirst({
      where: eq(userProfiles.username, candidate),
      columns: { id: true },
    });
    return NextResponse.json({
      username: candidate,
      available: !existing,
      reason: existing ? "That username is already taken." : undefined,
    });
  } catch (error) {
    console.error("GET /api/profile/username-available error:", error);
    return NextResponse.json({ error: "Failed to check username" }, { status: 500 });
  }
}
