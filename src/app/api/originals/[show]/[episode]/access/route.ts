import { NextResponse } from "next/server";
import { episodeAccess } from "@/server/originals/access";
import { findEpisode } from "@/server/originals/catalog";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** Tells a signed-in browser what it may do with this episode. The video route decides again by itself. */
export async function GET(_request: Request, { params }: { params: Promise<{ show: string; episode: string }> }) {
  const { show, episode } = await params;
  const record = await findEpisode(show, episode);
  if (!record) return NextResponse.json({ error: "There is no such episode." }, { status: 404, headers: NO_STORE });
  const { access } = await episodeAccess(record);
  return NextResponse.json({ access }, { headers: NO_STORE });
}
