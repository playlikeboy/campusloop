import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { CommunityHeader } from "@/features/communities/components/community-header";
import { CommunityMembersClient } from "@/features/communities/components/community-members-client";
import { BOARD_COLUMN } from "@/features/shell/components/board-page";
import { canListMembers, communityRole, visibleMembers } from "@/server/communities/membership";
import { getDb } from "@/server/db";
import { posts } from "@/server/db/schema";
import { privateMetadata } from "@/lib/seo";
import { getCachedAuthUser, getCachedCommunity, getCachedUserProfile } from "@/server/platform/server-cache";

interface PageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const comm = await getCachedCommunity(id);
  return privateMetadata(comm ? `c/${comm.name} members` : "Community members");
}

export default async function CommunityMembersPage({ params }: PageProps) {
  const { id } = await params;

  const user = await getCachedAuthUser();
  if (!user) redirect(`/sign-in?returnTo=${encodeURIComponent(`/communities/${id}/members`)}`);

  // Parallelize user profile and community lookup with request cache
  const [profile, comm] = await Promise.all([getCachedUserProfile(user.id), getCachedCommunity(id)]);

  if (!profile) redirect("/onboarding");
  if (!comm) notFound();

  const userMembership = comm.members.find((m) => m.userId === profile.id);
  const role = communityRole(comm, userMembership, profile.id);
  if (!canListMembers(comm, role, "ACTIVE")) redirect(`/communities/${comm.slug || comm.id}`);

  const db = getDb();
  // Count community posts
  const postsCount = (
    await db.query.posts.findMany({
      where: eq(posts.communityId, comm.id),
      columns: { id: true },
    })
  ).length;

  const { isMember, isAdmin } = role;
  const memberStatus = userMembership?.status || "NONE";
  const activeMembersCount = comm.members.filter((m) => m.status === "ACTIVE").length;

  const formattedMembers = visibleMembers(comm, profile.id).map((m) => ({
    id: m.id,
    userId: m.userId,
    role: m.role || "MEMBER",
    status: m.status || "ACTIVE",
    createdAt: m.createdAt,
    user: m.user,
  }));

  return (
    <div className={`${BOARD_COLUMN} min-h-dvh max-w-2xl pb-24`}>
      <CommunityHeader
        community={{
          id: comm.id,
          slug: comm.slug,
          name: comm.name,
          privacy: comm.privacy,
          avatarUrl: comm.avatarUrl,
          creatorId: comm.creatorId,
        }}
        membersCount={activeMembersCount}
        postsCount={postsCount}
        isMember={isMember}
        isAdmin={isAdmin}
        memberStatus={memberStatus}
      />

      <div className="pt-3">
        <CommunityMembersClient
          communityId={comm.id}
          communityName={comm.name}
          members={formattedMembers}
          isAdmin={isAdmin}
        />
      </div>
    </div>
  );
}
