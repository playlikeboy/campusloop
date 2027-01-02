import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { privateMetadata } from "@/lib/seo";
import { getCachedAuthUser, getCachedUserProfile } from "@/server/platform/server-cache";
import { NewLostFoundClient } from "@/features/board/components/lost-found/new-lost-found-client";

export const metadata: Metadata = privateMetadata("Report an item");

export default async function NewLostAndFoundPage() {
  const user = await getCachedAuthUser();
  if (!user) redirect("/sign-in?returnTo=/lost-and-found/new");

  const profile = await getCachedUserProfile(user.id);
  if (!profile) redirect("/onboarding");

  return (
    <NewLostFoundClient
      profileId={profile.id}
      defaultCampusName={profile.institution?.name || "your college"}
    />
  );
}
