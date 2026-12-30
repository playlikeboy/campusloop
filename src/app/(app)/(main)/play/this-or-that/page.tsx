import type { Metadata } from "next";
import { ThisOrThatClient } from "@/features/play/components/this-or-that-client";
import { requirePagePlayer } from "@/server/play/page-player";
import { privateMetadata } from "@/lib/seo";

export const metadata: Metadata = privateMetadata("This or That");

export default async function ThisOrThatPage() {
  await requirePagePlayer();
  return <ThisOrThatClient />;
}
