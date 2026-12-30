import { and, eq, type SQL, sql } from "drizzle-orm";
import type { getDb } from "@/server/db";
import { communities, communityMembers, posts } from "@/server/db/schema";

/**
 * SQL guard that keeps posts of communities the viewer may not read out of a
 * query on `posts`. Posts outside any community always pass.
 *
 * - `mode: "listing"` (feeds, search, trends, sitemaps): only PUBLIC communities,
 *   plus any community the viewer created or is an ACTIVE member of. UNLISTED
 *   communities stay out of listings, as they do from the community directory.
 * - `mode: "direct"` (a post opened by id or link): PUBLIC and UNLISTED pass,
 *   PRIVATE needs the creator or an ACTIVE membership.
 *
 * Pass `viewerProfileId: null` for anonymous or public surfaces (RSS, sitemaps):
 * only non-member rules apply.
 */
export function communityPostVisibleSql(
  viewerProfileId: string | null | undefined,
  mode: "listing" | "direct" = "listing"
): SQL {
  const viewer = viewerProfileId ?? null;
  // Inner tables use their own aliases (vis_c, vis_cm) written out by name. Inside a
  // relational query (`db.query.posts.findMany`) Drizzle re-qualifies every column
  // reference with the root table's alias, so `${communities.id}` would render as
  // "posts"."id" and the query would fail with "column ... does not exist".
  // Only the outer `${posts.communityId}` is interpolated, and that one belongs to the root.
  const openPrivacy = mode === "direct" ? sql`vis_c.privacy <> 'PRIVATE'` : sql`vis_c.privacy = 'PUBLIC'`;
  const viewerAccess = viewer
    ? sql` or vis_c.creator_id = ${viewer} or exists (
        select 1 from community_members vis_cm
        where vis_cm.community_id = vis_c.id
          and vis_cm.user_id = ${viewer}
          and vis_cm.status = 'ACTIVE'
      )`
    : sql``;
  return sql`(${posts.communityId} is null or exists (
    select 1 from communities vis_c
    where vis_c.id = ${posts.communityId}
      and (${openPrivacy}${viewerAccess})
  ))`;
}

/**
 * SQL guard for posts shared with "Only students at your college" (scope CAMPUS).
 * Every list of posts that people from other colleges can see must include it:
 * feeds, search, trends, related posts, sitemaps and RSS.
 *
 * A campus post passes for students of that college, for Campus Preview accounts
 * that follow the college, and for its own author. Two kinds always pass:
 * - community posts, because the community decides who reads them;
 * - starter posts, because nobody chose an audience for them.
 *
 * Opening a post by its direct link is not affected, so shared links keep working.
 * Pass `null` for signed-out and public surfaces.
 */
export function campusOnlyVisibleSql(viewerProfileId: string | null | undefined): SQL {
  const viewer = viewerProfileId ?? null;
  // The viewer lookups do not depend on the row, so Postgres runs each of them once.
  const viewerAccess = viewer
    ? sql` or ${posts.authorId} = ${viewer}
      or ${posts.institutionId} = (select vis_u.institution_id from user_profiles vis_u where vis_u.id = ${viewer})
      or (select vis_t.target_institution_ids from user_profiles vis_t where vis_t.id = ${viewer}) @> to_jsonb(${posts.institutionId}::text)`
    : sql``;
  return sql`(${posts.scope} <> 'CAMPUS' or ${posts.communityId} is not null or ${posts.isSeeded} = true${viewerAccess})`;
}

/** The same rule for one loaded post: is it limited to its author's college? */
export function isCampusOnlyPost(post: { scope: string; communityId: string | null; isSeeded: boolean }): boolean {
  return post.scope === "CAMPUS" && !post.communityId && !post.isSeeded;
}

/** In-memory twin of `communityPostVisibleSql` for a single row already loaded. */
export function canViewCommunityPost(input: {
  community: { privacy: string; creatorId?: string | null } | null | undefined;
  viewerProfileId: string | null | undefined;
  isActiveMember: boolean;
  mode?: "listing" | "direct";
}): boolean {
  const { community, viewerProfileId, isActiveMember } = input;
  if (!community) return true;
  const open = input.mode === "direct" ? community.privacy !== "PRIVATE" : community.privacy === "PUBLIC";
  if (open) return true;
  if (!viewerProfileId) return false;
  return community.creatorId === viewerProfileId || isActiveMember;
}

/**
 * Direct-access check for one post (detail API, post page, comments): PRIVATE
 * community posts need the creator or an ACTIVE membership. Loads the community
 * and membership only when the post sits in a non-public community.
 */
export async function viewerCanReadPost(
  db: ReturnType<typeof getDb>,
  post: { communityId: string | null },
  viewerProfileId: string | null | undefined
): Promise<boolean> {
  if (!post.communityId) return true;
  const community = await db.query.communities.findFirst({
    where: eq(communities.id, post.communityId),
    columns: { privacy: true, creatorId: true },
  });
  if (!community || community.privacy !== "PRIVATE") return true;
  if (!viewerProfileId) return false;
  if (community.creatorId === viewerProfileId) return true;
  const membership = await db.query.communityMembers.findFirst({
    where: and(eq(communityMembers.communityId, post.communityId), eq(communityMembers.userId, viewerProfileId)),
    columns: { status: true },
  });
  return canViewCommunityPost({ community, viewerProfileId, isActiveMember: membership?.status === "ACTIVE", mode: "direct" });
}
