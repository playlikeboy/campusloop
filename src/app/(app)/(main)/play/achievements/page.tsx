import type { Metadata } from "next";
import { AchievementsClient } from "@/features/play/components/achievements-client";
import { requirePagePlayer } from "@/server/play/page-player";
import { privateMetadata } from "@/lib/seo";

export const metadata: Metadata = privateMetadata("Badges");

export default async function AchievementsPage() {
  await requirePagePlayer();
  return <AchievementsClient />;
}
