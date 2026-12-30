import { NextResponse } from "next/server";
import { getInviteShareInfo } from "@/server/invite-loop/share-server";
import { requireProfile } from "@/server/auth/require-profile";

export const dynamic = "force-dynamic";

/** GET /api/invites/share: the signed-in member's invite link, prewritten message and real college count. */
export async function GET() {
  const auth = await requireProfile();
  if (!auth.ok) return auth.response;
  try {
    const info = await getInviteShareInfo({ profileId: auth.profile.id });
    if (!info) return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    return NextResponse.json(info, { headers: { "Cache-Control": "private, max-age=60" } });
  } catch (error) {
    console.error("GET /api/invites/share failed:", error);
    return NextResponse.json({ error: "Couldn't load your invite link" }, { status: 500 });
  }
}
