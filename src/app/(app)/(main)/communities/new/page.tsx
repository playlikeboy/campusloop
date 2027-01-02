import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CreateCommunityClient } from "@/features/communities/components/create-community-client";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { privateMetadata } from "@/lib/seo";

export const metadata: Metadata = privateMetadata("Start a community");

interface PageProps {
  searchParams: Promise<{ name?: string | string[] }>;
}

export default async function NewCommunityPage({ searchParams }: PageProps) {
  const user = await hexclaveServerApp.getUser();
  if (!user) redirect("/sign-in?returnTo=/communities/new");

  const { name } = await searchParams;
  return <CreateCommunityClient initialName={typeof name === "string" ? name : undefined} />;
}
