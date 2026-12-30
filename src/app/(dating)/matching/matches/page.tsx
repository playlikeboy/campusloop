import { privateMetadata } from "@/lib/seo";
import { MatchesClient } from "@/features/dating/components/matches-client";

export const metadata = privateMetadata("Matches");

export default function MatchingMatchesPage() {
  return <MatchesClient />;
}
