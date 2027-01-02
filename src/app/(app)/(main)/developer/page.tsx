import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BoardPage } from "@/features/shell/components/board-page";
import { DeveloperMcpClient } from "@/features/developer/components/developer-mcp-client";
import { AppsSection } from "@/features/oauth/components/apps-section";
import { getDb } from "@/server/db";
import { oauthClients, userMcpKeys, userProfiles } from "@/server/db/schema";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { privateMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = privateMetadata("Developer settings");

export default async function DeveloperPortalPage() {
  const user = await hexclaveServerApp.getUser();
  if (!user) redirect("/sign-in?returnTo=/developer");

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
    with: {
      institution: true,
    },
  });

  if (!profile) redirect("/onboarding");

  const [initialKeys, apps] = await Promise.all([
    db.query.userMcpKeys.findMany({
      where: eq(userMcpKeys.userId, profile.id),
      orderBy: [desc(userMcpKeys.createdAt)],
    }),
    db.query.oauthClients.findMany({
      where: eq(oauthClients.ownerProfileId, profile.id),
      orderBy: [desc(oauthClients.createdAt)],
    }),
  ]);

  return (
    <BoardPage
      loose
      title="Developer settings"
      description="Your Login with CampusLoop apps and your AI agent keys."
      className="max-w-4xl"
    >
      <AppsSection apps={apps} />
      <DeveloperMcpClient
        initialKeys={initialKeys}
        studentUsername={profile.username}
        collegeName={profile.institution?.name || "Campus"}
      />
    </BoardPage>
  );
}
