import { isAllowedFile, findEpisode, readShows } from "@/server/originals/catalog";
import { sendCover } from "@/server/originals/files";

export const dynamic = "force-dynamic";

/** The cover of an episode that is out or next. Later ones stay closed, like on the pages. */
export async function GET(request: Request, { params }: { params: Promise<{ show: string; episode: string }> }) {
  const { show, episode } = await params;
  const [record, shows] = await Promise.all([findEpisode(show, episode), readShows()]);
  const view = shows.find((entry) => entry.slug === show)?.episodes.find((entry) => String(entry.number) === episode);
  const url = record?.episode.cover;
  if (!view?.cover || !url || !isAllowedFile(url)) return new Response("No cover", { status: 404 });
  return sendCover(request, url);
}
