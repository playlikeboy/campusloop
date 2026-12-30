import type { Metadata } from "next";
import { DpBattleClient } from "@/features/play/components/dp/dp-battle-client";
import { requirePagePlayer } from "@/server/play/page-player";
import { privateMetadata } from "@/lib/seo";

export const metadata: Metadata = privateMetadata("DP Battle");

export default async function DpBattlePage() {
  await requirePagePlayer();
  return <DpBattleClient />;
}
