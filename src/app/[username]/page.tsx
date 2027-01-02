import { and, desc, eq, or, sql } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import {
  loadAuthorPosts,
  loadExternalPosts,
  toFeedPosts,
} from "@/server/posts/load-profile-posts";
import { ProfileClientView } from "@/features/profile/components/profile-client";
import { toProfileView } from "@/features/profile/lib/profile-view-model";
import { PublicProfileView } from "@/features/profile/components/public/public-profile-view";
import { AppShell } from "@/features/shell/components/app-shell";
import { MotionProvider } from "@/ui/motion-provider";
import { ProfileSkeleton } from "@/ui/skeleton-card";
import { getDb } from "@/server/db";
import { academicPlaylists, academicResources, articles, institutions, userProfiles } from "@/server/db/schema";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { getFollowCounts, getFollowState } from "@/server/social/follows";
import { getShowSeededPosts } from "@/server/platform/platform-config";
import { absoluteUrl, breadcrumbJsonLd, buildMetadata } from "@/lib/seo";
import { JsonLd } from "@/lib/seo/json-ld-script";
import { loadShellProfile } from "@/server/platform/server-cache";
import { getClientTrust } from "@/server/auth/trust-server";
import { hasPublicPage } from "@/server/auth/user-sanctions";

interface VanityProfileProps {
  params: Promise<{ username: string }>;
  searchParams?: Promise<{
    mode?: string;
    viewer?: string;
    view?: string;
    tab?: string;
    [key: string]: string | string[] | undefined;
  }>;
}

function parseHandle(raw: string) {
  const decoded = decodeURIComponent(raw);
  return { hasAt: decoded.startsWith("@"), username: decoded.replace(/^@/, "") };
}

async function findProfile(username: string) {
  const row = await getDb().query.userProfiles.findFirst({
    where: or(eq(userProfiles.username, username), sql`lower(${userProfiles.username}) = lower(${username})`),
    with: { institution: true },
  });
  return row && hasPublicPage(row) ? row : undefined;
}

export async function generateMetadata({ params }: VanityProfileProps): Promise<Metadata> {
  const { hasAt, username } = parseHandle((await params).username);
  const [profile, showSeeded] = await Promise.all([findProfile(username), getShowSeededPosts()]);
  if (!profile || (!showSeeded && profile.isSeeded)) {
    // Streaming metadata would commit a 200 before notFound() ran here; the page body throws the real 404.
    // Throwing notFound() here instead dropped the noindex for some crawlers (bingbot saw index,follow).
    return { title: "Profile not found", robots: { index: false, follow: false } };
  }
  if (!hasAt) redirect(`/@${username}`);

  const bio = (profile.bio || profile.headline || "").replace(/\s+/g, " ").trim();
  const college = profile.institution?.name;
  return buildMetadata({
    title: `${profile.displayName} (@${profile.username})`,
    description:
      bio.length >= 40
        ? bio.slice(0, 160)
        : `See posts, notes and articles by @${profile.username}${college ? ` from ${college}` : ""} on CampusLoop.`,
    path: `/@${profile.username}`,
    type: "profile",
    image: profile.avatarUrl ? { url: profile.avatarUrl, alt: profile.displayName } : undefined,
    // Profiles are personal pages: shareable, but kept out of search (robots.ts disallows /@).
    noindex: true,
  });
}

export default async function VanityProfilePage({ params, searchParams }: VanityProfileProps) {
  const { hasAt, username } = parseHandle((await params).username);
  const search = searchParams ? await searchParams : undefined;
  const isViewerMode =
    search?.mode === "viewer" ||
    search?.viewer === "true" ||
    search?.view === "viewer" ||
    search?.view === "public";

  const db = getDb();
  const [user, row, showSeeded] = await Promise.all([
    hexclaveServerApp.getUser(),
    findProfile(username),
    getShowSeededPosts(),
  ]);
  if (!row || (!showSeeded && row.isSeeded)) notFound();
  if (!hasAt) redirect(`/@${username}`);

  const viewer =
    user && !isViewerMode
      ? await db.query.userProfiles.findFirst({ where: eq(userProfiles.userId, user.id) })
      : null;
  if (user && !isViewerMode && !viewer) {
    redirect(`/onboarding?returnTo=${encodeURIComponent(`/@${row.username}`)}`);
  }
  // The owner always lands on the editable /profile page.
  if (viewer && viewer.id === row.id) redirect("/profile");

  const profile = toProfileView(row);
  const postRows = await loadAuthorPosts(row, showSeeded, viewer?.id ?? null);

  if (viewer) {
    const [external, college, followState] = await Promise.all([
      loadExternalPosts(postRows.map((p) => p.id)),
      viewer.institutionId
        ? db.query.institutions.findFirst({ where: eq(institutions.id, viewer.institutionId) })
        : Promise.resolve(null),
      getFollowState(row.id, viewer.id),
    ]);
    return (
      <AppShell
        trust={await getClientTrust(viewer)}
        profile={await loadShellProfile(viewer)}
        collegeName={college?.name ?? "Your college"}
        isAdmin={viewer.role === "ADMIN"}
      >
        <div className="py-4 sm:py-6">
          <MotionProvider>
            <Suspense fallback={<ProfileSkeleton />}>
              <ProfileClientView
                profile={profile}
                formattedPosts={toFeedPosts(postRows, external, viewer.id)}
                isOwnProfile={false}
                currentUserId={viewer.id}
                followersCount={followState.followersCount}
                followingCount={followState.followingCount}
                friendsCount={followState.friendsCount}
                isFollowedByViewer={followState.isFollowedByViewer}
              />
            </Suspense>
          </MotionProvider>
        </div>
      </AppShell>
    );
  }

  const [external, counts, resources, playlists, published] = await Promise.all([
    loadExternalPosts(postRows.map((p) => p.id)),
    getFollowCounts(row.id),
    db.query.academicResources.findMany({
      where: eq(academicResources.uploaderId, row.id),
      orderBy: [desc(academicResources.createdAt)],
      limit: 6,
    }),
    db.query.academicPlaylists.findMany({
      where: eq(academicPlaylists.creatorId, row.id),
      orderBy: [desc(academicPlaylists.createdAt)],
      limit: 4,
    }),
    db.query.articles.findMany({
      where: and(eq(articles.authorId, row.id), eq(articles.status, "PUBLISHED")),
      orderBy: [desc(articles.publishedAt)],
      limit: 12,
    }),
  ]);

  const path = `/@${profile.username}`;
  const jsonLd = (
    <JsonLd
      data={[
        {
          "@type": "ProfilePage",
          "@id": absoluteUrl(path),
          url: absoluteUrl(path),
          dateCreated: row.createdAt.toISOString(),
          mainEntity: {
            "@type": "Person",
            name: profile.displayName,
            alternateName: `@${profile.username}`,
            identifier: profile.username,
            description: profile.bio || profile.headline || undefined,
            image: profile.avatarUrl || undefined,
            url: absoluteUrl(path),
            affiliation: profile.institution
              ? { "@type": "CollegeOrUniversity", name: profile.institution.name }
              : undefined,
          },
        },
        breadcrumbJsonLd([{ name: `@${profile.username}`, path }]),
      ]}
    />
  );

  return (
    <PublicProfileView
      profile={profile}
      jsonLd={jsonLd}
      posts={postRows.map((p) => ({
        id: p.id,
        title: p.title,
        body: p.body,
        votes: p.votes,
        comments: p.comments,
        pollOptions: p.pollOptions,
        externalUrl: external.get(p.id)?.canonicalUrl ?? null,
      }))}
      articles={published}
      resources={resources}
      playlists={playlists}
      followersCount={counts.followersCount}
      followingCount={counts.followingCount}
    />
  );
}
