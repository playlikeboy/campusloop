import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currencyForCountry, currencySymbol } from "@/lib/dates/locale-format";
import { privateMetadata } from "@/lib/seo";
import { getCachedAuthUser, getCachedUserProfile } from "@/server/platform/server-cache";
import { HubCreateClient } from "@/features/board/components/create/hub-create-client";

export const metadata: Metadata = privateMetadata("List a room");

export default async function NewHousingPage() {
  const user = await getCachedAuthUser();
  if (!user) redirect("/sign-in?returnTo=/housing/new");

  const profile = await getCachedUserProfile(user.id);
  if (!profile) redirect("/onboarding");

  return (
    <HubCreateClient
      initialType="housing"
      profileId={profile.id}
      currencySymbol={currencySymbol(currencyForCountry(profile.institution?.country))}
    />
  );
}
