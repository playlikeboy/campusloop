/** Settings of CampusLoop Originals. Described in docs/ORIGINALS.md. */

const PUBLISHED_MANIFEST =
  "https://raw.githubusercontent.com/campusloop-space/social-media-reels-posts/main/video-production/plan/originals.json";

/** Where the episode plan is published. Another address is only for local tests. */
export function originalsManifestUrl(): string {
  return process.env.ORIGINALS_MANIFEST_URL || PUBLISHED_MANIFEST;
}

/** Opens the sealed addresses of early videos. Without it members get no early access and nothing promises it. */
export function originalsKey(): string | null {
  return process.env.ORIGINALS_KEY || null;
}
