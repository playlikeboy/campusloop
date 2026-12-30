import type { Metadata } from "next";
import { MemeComposer } from "@/features/play/components/memes/meme-composer";
import { requirePagePlayer } from "@/server/play/page-player";
import { privateMetadata } from "@/lib/seo";

export const metadata: Metadata = privateMetadata("Post a meme");

export default async function NewMemePage() {
  await requirePagePlayer();
  return <MemeComposer />;
}
