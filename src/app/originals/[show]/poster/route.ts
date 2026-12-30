import { isAllowedFile, readManifest } from "@/server/originals/catalog";
import { sendCover } from "@/server/originals/files";

export const dynamic = "force-dynamic";

/** The poster of a show. */
export async function GET(request: Request, { params }: { params: Promise<{ show: string }> }) {
  const { show } = await params;
  const url = (await readManifest()).shows.find((entry) => entry.slug === show)?.poster;
  if (!url || !isAllowedFile(url)) return new Response("No poster", { status: 404 });
  return sendCover(request, url);
}
