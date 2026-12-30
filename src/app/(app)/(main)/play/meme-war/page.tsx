import type { Metadata } from "next";
import { MemeWarClient } from "@/features/play/components/memes/meme-war-client";
import { requirePagePlayer } from "@/server/play/page-player";
import { privateMetadata } from "@/lib/seo";

export const metadata: Metadata = privateMetadata("Meme War");

export default async function MemeWarPage() {
  await requirePagePlayer();
  return <MemeWarClient />;
}
