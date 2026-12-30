import { privateMetadata } from "@/lib/seo";
import { LikesClient } from "@/features/dating/components/likes-client";

export const metadata = privateMetadata("Likes");

export default function MatchingLikesPage() {
  return <LikesClient />;
}
