import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currencyForCountry, currencySymbol } from "@/lib/dates/locale-format";
import { privateMetadata } from "@/lib/seo";
import { getCachedAuthUser, getCachedUserProfile } from "@/server/platform/server-cache";
import { CreateListingClient } from "@/features/board/components/listing/create-listing-client";

export const metadata: Metadata = privateMetadata("Sell something");

export default async function NewBuyAndSellPage() {
  const user = await getCachedAuthUser();
  if (!user) redirect("/sign-in?returnTo=/buy-and-sell/new");

  const profile = await getCachedUserProfile(user.id);
  if (!profile) redirect("/onboarding");

  return <CreateListingClient profileId={profile.id} currencySymbol={currencySymbol(currencyForCountry(profile.institution?.country))} />;
}
