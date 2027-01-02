import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currencyForCountry, currencySymbol } from "@/lib/dates/locale-format";
import { privateMetadata } from "@/lib/seo";
import { getCachedAuthUser, getCachedUserProfile } from "@/server/platform/server-cache";
import { HubCreateClient } from "@/features/board/components/create/hub-create-client";

export const metadata: Metadata = privateMetadata("Post a listing");

export default async function NewHubListingPage() {
  const user = await getCachedAuthUser();
  if (!user) redirect("/sign-in?returnTo=/hub/new");

  const profile = await getCachedUserProfile(user.id);
  if (!profile) redirect("/onboarding");

  return <HubCreateClient profileId={profile.id} currencySymbol={currencySymbol(currencyForCountry(profile.institution?.country))} />;
}
