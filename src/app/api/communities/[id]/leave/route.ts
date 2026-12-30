import { eq, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { communities, userProfiles } from "@/server/db/schema";
import { endMembership } from "@/server/communities/membership";
import { getCachedAuthUser } from "@/server/platform/server-cache";

export const dynamic = "force-dynamic";

interface RouteProps {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, { params }: RouteProps) {
  try {
    const { id: paramId } = await params;
    const user = await getCachedAuthUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized", message: "Sign in required" }, { status: 401 });
    }

    const db = getDb();
    const profile = await db.query.userProfiles.findFirst({
      where: eq(userProfiles.userId, user.id),
    });

    if (!profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }

    const comm = await db.query.communities.findFirst({
      where: or(eq(communities.id, paramId), eq(communities.slug, paramId)),
    });

    if (!comm) {
      return NextResponse.json({ error: "Not Found", message: "Community not found" }, { status: 404 });
    }

    const left = await endMembership(comm, profile.id);
    if (!left.ok) return NextResponse.json({ error: "Forbidden", message: left.error }, { status: 400 });

    revalidatePath(`/communities/${comm.slug || comm.id}`);
    revalidatePath("/communities");

    return NextResponse.json({ success: true, joined: false });
  } catch (error) {
    console.error("POST /api/communities/[id]/leave error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function DELETE(request: Request, props: RouteProps) {
  return POST(request, props);
}
