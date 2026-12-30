import { NextResponse } from "next/server";
import { boostPost } from "@/server/plans/boost";
import { requireProfile } from "@/server/auth/require-profile";

export const dynamic = "force-dynamic";

/** Pro: boost one of your posts for 24h, once a week. Body: { postId }. */
export async function POST(req: Request) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const body = (await req.json().catch(() => null)) as { postId?: unknown } | null;
    const postId = typeof body?.postId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(body.postId) ? body.postId : null;
    if (!postId) return NextResponse.json({ error: "Pick a post to boost." }, { status: 400 });
    const result = await boostPost(auth.profile, postId);
    if (!result.ok) return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
    return NextResponse.json({ ok: true, expiresAt: result.expiresAt.toISOString() });
  } catch (error) {
    console.error("POST /api/plans/boost failed:", error);
    return NextResponse.json({ error: "Couldn't boost that post. Try again." }, { status: 500 });
  }
}
