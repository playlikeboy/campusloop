/**
 * What a community can be about. The create form, the settings page and the
 * filters on /communities all read this list, so a new community always lands
 * under a filter that exists.
 */
export const COMMUNITY_CATEGORIES = [
  { id: "Tech & Coding", label: "Tech & coding" },
  { id: "Academics & Placements", label: "Study & placements" },
  { id: "Campus Life", label: "Campus life" },
  { id: "Gaming & Anime", label: "Gaming & anime" },
  { id: "Music & Arts", label: "Music & arts" },
  { id: "Career & Startups", label: "Careers & startups" },
  { id: "Sports & Fitness", label: "Sports & fitness" },
  { id: "Campus Services", label: "Campus services" },
  { id: "General", label: "General" },
] as const;

/** The create form used this name until 30 December 2026. Rows saved with it count as Music & Arts. */
export const LEGACY_ARTS_CATEGORY = "Cultural & Arts";

/** The category under its present name. Anything this list does not know is kept as it is. */
export function currentCommunityCategory(category: string | null | undefined): string {
  if (!category) return "General";
  return category === LEGACY_ARTS_CATEGORY ? "Music & Arts" : category;
}
