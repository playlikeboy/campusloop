import type { Metadata } from "next";
import { TriviaClient } from "@/features/play/components/trivia/trivia-client";
import { requirePagePlayer } from "@/server/play/page-player";
import { privateMetadata } from "@/lib/seo";

export const metadata: Metadata = privateMetadata("Campus Trivia");

export default async function TriviaPage() {
  await requirePagePlayer();
  return <TriviaClient />;
}
