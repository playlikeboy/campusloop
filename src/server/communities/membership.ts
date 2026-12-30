import { and, eq, ne, type SQL, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { communities, type Community, type CommunityMember, communityMembers } from "@/server/db/schema";
import { adjustCommunityPoints, COMMUNITY_JOIN_POINTS } from "@/server/social/social-points";

/**
 * Joining and leaving a club, and who may see its members. The website, the
 * phone API and the MCP server all ask here, so a ban holds behind every door.
 */

export const BANNED_FROM_COMMUNITY = "You are banned from this community";
export const CREATOR_CANNOT_LEAVE =
  "The founding creator cannot leave the community. You can archive or delete it instead.";

const rowOf = (communityId: string, profileId: string): SQL | undefined =>
  and(eq(communityMembers.communityId, communityId), eq(communityMembers.userId, profileId));

/**
 * Joins a club, or asks to join a private one. A row that is already there stays
 * as it is: joining again never lifts a ban and never approves a request.
 */
export async function startMembership(
  community: Pick<Community, "id" | "privacy">,
  profileId: string
): Promise<{ status: string; isNew: boolean }> {
  const db = getDb();
  const existing = await db.query.communityMembers.findFirst({ where: rowOf(community.id, profileId) });
  if (existing) return { status: existing.status, isNew: false };

  const status = community.privacy === "PRIVATE" ? "PENDING" : "ACTIVE";
  await db
    .insert(communityMembers)
    .values({ communityId: community.id, userId: profileId, role: "MEMBER", status });
  if (status === "ACTIVE") await adjustCommunityPoints(community.id, COMMUNITY_JOIN_POINTS);
  return { status, isNew: true };
}

/**
 * Leaves a club or withdraws a request. A ban row stays: deleting it would let
 * the banned person join again. The condition is part of the DELETE, so a ban
 * set at the same moment is safe too.
 */
export async function endMembership(
  community: Pick<Community, "id" | "creatorId">,
  profileId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (community.creatorId === profileId) return { ok: false, error: CREATOR_CANNOT_LEAVE };
  const removed = await getDb()
    .delete(communityMembers)
    .where(and(rowOf(community.id, profileId), ne(communityMembers.status, "BANNED")))
    .returning({ status: communityMembers.status });
  // An active member's join gave the club points. Leaving takes them back, so
  // leaving and joining again cannot farm them.
  if (removed.some((row) => row.status === "ACTIVE")) {
    await adjustCommunityPoints(community.id, -COMMUNITY_JOIN_POINTS);
  }
  return { ok: true };
}

type Role = { isMember: boolean; isAdmin: boolean };

/** What a person is in a club. Only an active row counts, so a banned admin is not an admin. */
export function communityRole(
  community: Pick<Community, "creatorId">,
  membership: Pick<CommunityMember, "role" | "status"> | null | undefined,
  profileId: string | null
): Role {
  const isMember = membership?.status === "ACTIVE";
  const isCreator = profileId !== null && community.creatorId === profileId;
  return { isMember, isAdmin: isCreator || (isMember && membership.role === "ADMIN") };
}

/**
 * May this person see the club's rows with this status? Requests and bans are for
 * the club's own admins. The members of a private club are for its members.
 */
export function canListMembers(community: Pick<Community, "privacy">, viewer: Role, status: string): boolean {
  if (viewer.isAdmin) return true;
  return status === "ACTIVE" && (community.privacy !== "PRIVATE" || viewer.isMember);
}

/** The loaded member rows of a club that this person may see. */
export function visibleMembers<Row extends Pick<CommunityMember, "userId" | "role" | "status">>(
  community: Pick<Community, "privacy" | "creatorId"> & { members: Row[] },
  profileId: string | null
): Row[] {
  const own = community.members.find((row) => row.userId === profileId);
  const viewer = communityRole(community, own, profileId);
  return community.members.filter((row) => canListMembers(community, viewer, row.status));
}

/**
 * Two extra columns for a list of clubs: the number of active members, and whether
 * this person is one of them. They are correlated subqueries, so no member rows are
 * loaded. The alias `cm` is explicit because the relational query builder rewrites
 * column references to the root table.
 */
export function membershipColumns(profileId: string | null): {
  activeMembersCount: SQL.Aliased<number>;
  viewerIsMember: SQL.Aliased<boolean>;
} {
  return {
    activeMembersCount:
      sql<number>`(select count(*)::int from ${communityMembers} cm where cm.community_id = ${communities.id} and cm.status = 'ACTIVE')`.as(
        "active_members_count"
      ),
    viewerIsMember: (profileId
      ? sql<boolean>`exists (select 1 from ${communityMembers} cm where cm.community_id = ${communities.id} and cm.user_id = ${profileId} and cm.status = 'ACTIVE')`
      : sql<boolean>`false`
    ).as("viewer_is_member"),
  };
}
