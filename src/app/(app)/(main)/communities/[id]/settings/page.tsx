import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { CommunityHeader } from "@/features/communities/components/community-header";
import { CommunitySettingsClient } from "@/features/communities/components/community-settings-client";
import { BOARD_COLUMN } from "@/features/shell/components/board-page";
import { communityRole } from "@/server/communities/membership";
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
  return privateMetadata(comm ? `c/${comm.name} settings` : "Community settings");
}

export default async function CommunitySettingsPage({ params }: PageProps) {
  const { id } = await params;

  const user = await getCachedAuthUser();
  if (!user) redirect(`/sign-in?returnTo=${encodeURIComponent(`/communities/${id}/settings`)}`);

  // Parallelize user profile and community lookup with request cache
  const [profile, comm] = await Promise.all([getCachedUserProfile(user.id), getCachedCommunity(id)]);

  if (!profile) redirect("/onboarding");
  if (!comm) notFound();

  const userMembership = comm.members.find((m) => m.userId === profile.id);
  const { isMember, isAdmin } = communityRole(comm, userMembership, profile.id);

  // If not admin, redirect to community page
  if (!isAdmin) {
    redirect(`/communities/${comm.slug || comm.id}`);
  }

  const db = getDb();
  // Count community posts
  const postsCount = (
    await db.query.posts.findMany({
      where: eq(posts.communityId, comm.id),
      columns: { id: true },
    })
  ).length;

  const activeMembersCount = comm.members.filter((m) => m.status === "ACTIVE").length;

  return (
    <div className={`${BOARD_COLUMN} min-h-dvh max-w-2xl pb-24`}>
      <CommunityHeader
        community={comm}
        membersCount={activeMembersCount}
        postsCount={postsCount}
        isMember={isMember}
        isAdmin={isAdmin}
        memberStatus={userMembership?.status || "NONE"}
      />

      <div className="pt-3">
        <CommunitySettingsClient
          community={{
            id: comm.id,
            slug: comm.slug,
            name: comm.name,
            description: comm.description,
            category: comm.category,
            privacy: comm.privacy,
            allowAnonymousPosts: comm.allowAnonymousPosts,
            verifiedOnlyPosting: comm.verifiedOnlyPosting,
            rules: comm.rules,
            avatarUrl: comm.avatarUrl,
            bannerUrl: comm.bannerUrl,
          }}
        />
      </div>
    </div>
  );
}
