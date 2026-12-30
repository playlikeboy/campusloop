import type { Metadata } from "next";
import { BranchWarsClient } from "@/features/play/components/branch-wars-client";
import { requirePagePlayer } from "@/server/play/page-player";
import { privateMetadata } from "@/lib/seo";

export const metadata: Metadata = privateMetadata("Branch Wars");

export default async function BranchWarsPage() {
  await requirePagePlayer();
  return <BranchWarsClient />;
}
