import { and, eq, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { communities, communityMembers, userProfiles } from "@/server/db/schema";
import { runInBackground } from "@/server/platform/background";
import { notifyCommunityJoinRequest } from "@/server/communities/community-notifications";
import { recordStreakActivity } from "@/server/streaks/streak-service";
import { getCachedAuthUser } from "@/server/platform/server-cache";
import { requireCapability } from "@/server/auth/trust-server";
import { adjustCommunityPoints, COMMUNITY_JOIN_POINTS } from "@/server/social/social-points";

export const dynamic = "force-dynamic";

interface RouteProps {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, { params }: RouteProps) {
  try {
    const { id: paramId } = await params;
    const user = await getCachedAuthUser();
    if (!user) {
      return NextResponse.json(
        { error: "Unauthorized", message: "Sign in to join communities" },
        { status: 401 }
      );
    }

    const db = getDb();
    const profile = await db.query.userProfiles.findFirst({
      where: eq(userProfiles.userId, user.id),
    });

    if (!profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }
    const capabilityBlocked = await requireCapability(profile, "join_community");
    if (capabilityBlocked) return capabilityBlocked;

    const comm = await db.query.communities.findFirst({
      where: or(eq(communities.id, paramId), eq(communities.slug, paramId)),
    });

    if (!comm) {
      return NextResponse.json({ error: "Not Found", message: "Community not found" }, { status: 404 });
    }

    // Check existing membership
    const existing = await db.query.communityMembers.findFirst({
      where: and(eq(communityMembers.communityId, comm.id), eq(communityMembers.userId, profile.id)),
    });

    if (existing) {
      return NextResponse.json({
        success: true,
        alreadyMember: true,
        joined: existing.status === "ACTIVE",
        status: existing.status,
      });
    }

    const status = comm.privacy === "PRIVATE" ? "PENDING" : "ACTIVE";

    await db.insert(communityMembers).values({
      communityId: comm.id,
      userId: profile.id,
      role: "MEMBER",
      status,
    });

    if (status === "ACTIVE") {
      // Reversed when the member leaves (POST /api/communities/[id]/leave).
      await adjustCommunityPoints(comm.id, COMMUNITY_JOIN_POINTS);

      runInBackground(
        recordStreakActivity({
          userId: profile.id,
          eventType: "COMMUNITY_JOIN",
          resourceId: comm.id,
        }),
        "streak activity"
      );
    }

    if (status === "PENDING") {
      // Private community: the creator and admins have to approve, so tell them.
      runInBackground(notifyCommunityJoinRequest(comm, profile), "community join request notification");
    }

    revalidatePath(`/communities/${comm.slug || comm.id}`);
    revalidatePath("/communities");

    return NextResponse.json({
      success: true,
      joined: status === "ACTIVE",
      status,
    });
  } catch (error) {
    console.error("POST /api/communities/[id]/join error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
