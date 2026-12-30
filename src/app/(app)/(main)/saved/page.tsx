import { privateMetadata } from "@/lib/seo";
import { SavedClient } from "@/features/saved/components/saved-client";

export const metadata = privateMetadata("Saved");

export default function SavedPostsPage() {
  return <SavedClient />;
}
