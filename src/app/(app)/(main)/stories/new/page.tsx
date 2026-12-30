import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { userProfiles } from "@/server/db/schema";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { privateMetadata } from "@/lib/seo";
import { checkCapability } from "@/server/auth/trust-server";
import { StoryCreator } from "@/features/stories/components/story-creator";

export const metadata = privateMetadata("New story");

interface CreateStoryPageProps {
  searchParams: Promise<{ text?: string; media?: string }>;
}

export default async function CreateStoryPage({ searchParams }: CreateStoryPageProps) {
  const { text, media } = await searchParams;
  let initialMediaUrl: string | null = null;
  if (media) {
    try {
      const parsed = new URL(media);
      if (parsed.protocol === "https:") initialMediaUrl = parsed.toString();
    } catch {
      // Ignore malformed or non-HTTPS prefill URLs.
    }
  }

  const user = await hexclaveServerApp.getUser();
  if (!user) {
    redirect("/sign-in");
  }

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
    with: {
      institution: true,
    },
  });

  if (!profile) {
    redirect("/onboarding");
  }

  // Unverified members post stories only while /admin/access allows it.
  if (!(await checkCapability(profile, "stories", { countUsage: false })).ok) {
    redirect("/settings/verify");
  }

  return (
    <StoryCreator
      profile={profile}
      initialText={typeof text === "string" ? text.slice(0, 160) : ""}
      initialMediaUrl={initialMediaUrl}
    />
  );
}
