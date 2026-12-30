import { NextResponse } from "next/server";
import { dismissChecklist, getChecklist, markInviteShared } from "@/server/onboarding/onboarding-checklist-server";
import { requireProfile } from "@/server/auth/require-profile";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** The first-session "Get started" checklist (src/lib/onboarding/onboarding-checklist.ts). */
export async function GET() {
  const auth = await requireProfile();
  if (!auth.ok) return auth.response;
  try {
    const state = await getChecklist(auth.profile.id);
    return NextResponse.json(state, { headers: NO_STORE });
  } catch (error) {
    console.error("GET /api/profile/me/checklist failed:", error);
    return NextResponse.json({ error: "Couldn't load the checklist" }, { status: 500 });
  }
}

/**
 * `{ "dismissed": true }` hides the card for good.
 * `{ "invited": true }` records that the member sent their invite link.
 */
export async function PATCH(req: Request) {
  const auth = await requireProfile();
  if (!auth.ok) return auth.response;
  const body = (await req.json().catch(() => ({}))) as { dismissed?: unknown; invited?: unknown };
  if (body.dismissed !== true && body.invited !== true) {
    return NextResponse.json({ error: "Send { dismissed: true } or { invited: true }" }, { status: 400 });
  }
  try {
    if (body.invited === true) await markInviteShared(auth.profile.id);
    else await dismissChecklist(auth.profile.id);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    console.error("PATCH /api/profile/me/checklist failed:", error);
    return NextResponse.json({ error: "Couldn't hide the checklist" }, { status: 500 });
  }
}
