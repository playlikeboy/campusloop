import { NextResponse } from "next/server";
import { episodeAccess } from "@/server/originals/access";
import { findEpisode } from "@/server/originals/catalog";
import { streamVideo } from "@/server/originals/files";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** The video of an episode: for everybody once it is out, for members a day before. */
export async function GET(request: Request, { params }: { params: Promise<{ show: string; episode: string }> }) {
  const { show, episode } = await params;
  const record = await findEpisode(show, episode);
  if (!record) return NextResponse.json({ error: "There is no such episode." }, { status: 404, headers: NO_STORE });

  const { access, file } = await episodeAccess(record);
  if (file) return streamVideo(request, file, access === "open");
  if (access === "join") {
    return NextResponse.json({ error: "Join to watch this episode before it comes out." }, { status: 401, headers: NO_STORE });
  }
  return NextResponse.json({ error: "This episode is not out yet." }, { status: 404, headers: NO_STORE });
}
