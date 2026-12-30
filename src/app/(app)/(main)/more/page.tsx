import type { Metadata } from "next";
import { getCampusOpen } from "@/lib/campus-unlock-server";
import { privateMetadata } from "@/lib/seo";
import { getCachedAuthUser, getCachedUserProfile } from "@/lib/server-cache";
import { MoreClient } from "./more-client";

// An in-app menu, not a page for search results. /ecosystem redirects here.
export const metadata: Metadata = privateMetadata("More");

export default async function MorePage() {
  // Same cached rows the layout reads, so this adds no query.
  const user = await getCachedAuthUser();
  const profile = user ? await getCachedUserProfile(user.id) : null;
  return <MoreClient campusOpen={await getCampusOpen(profile?.institution)} />;
}
