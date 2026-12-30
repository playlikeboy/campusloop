import type { Metadata } from "next";
import { PlayHub } from "@/features/play/components/play-hub";
import { featuredGames, roundedGameCount } from "@/server/games/catalog";
import { getPlayHub, type PlayHubData } from "@/server/play/hub";
import { requirePagePlayer } from "@/server/play/page-player";
import { privateMetadata } from "@/lib/seo";

export const metadata: Metadata = privateMetadata("Play");
export const dynamic = "force-dynamic";

export default async function PlayPage() {
  const profile = await requirePagePlayer();
  let data: PlayHubData | null = null;
  try {
    data = await getPlayHub(profile);
  } catch (e) {
    // Tables not migrated yet or a database hiccup: show the calm fallback.
    console.error("[play] hub failed:", e);
  }
  return <PlayHub data={data} featuredGames={featuredGames(12)} gameCountLabel={roundedGameCount()} />;
}
