import { privateMetadata } from "@/lib/seo";
import { NewPlaylistClient } from "@/features/academics/components/playlists/new-playlist-client";

export const metadata = privateMetadata("New study playlist");

export default function NewPlaylistPage() {
  return <NewPlaylistClient />;
}
