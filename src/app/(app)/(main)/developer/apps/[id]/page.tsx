import { and, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { BoardPage } from "@/features/shell/components/board-page";
import { AppCredentials } from "@/features/oauth/components/app-credentials";
import { AppForm } from "@/features/oauth/components/app-form";
import { Quickstart } from "@/features/oauth/components/quickstart";
import { getDb } from "@/server/db";
import { oauthClients } from "@/server/db/schema";
import { privateMetadata } from "@/lib/seo";
import { getCachedAuthUser, getCachedUserProfile } from "@/server/platform/server-cache";

export const dynamic = "force-dynamic";
export const metadata: Metadata = privateMetadata("App settings");

export default async function OauthAppPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCachedAuthUser().catch(() => null);
  if (!user) redirect(`/sign-in?returnTo=/developer/apps/${id}`);
  const profile = await getCachedUserProfile(user.id);
  if (!profile) redirect("/onboarding");
  const app = await getDb().query.oauthClients.findFirst({
    where: and(eq(oauthClients.id, id), eq(oauthClients.ownerProfileId, profile.id)),
  });
  if (!app) notFound();

  return (
    <BoardPage
      loose
      title={app.name}
      description={`${app.usersCount} ${app.usersCount === 1 ? "student" : "students"} signed in · ${
        app.type === "PUBLIC" ? "Browser or mobile app (PKCE)" : "Web app with a server"
      }`}
      back={{ href: "/developer", label: "Back to developer settings" }}
      className="max-w-5xl space-y-6"
    >
      {app.status === "SUSPENDED" && (
        <p role="alert" className="rounded-md bg-danger-subtle p-3 text-sm font-semibold text-danger">
          This app is suspended. Sign-ins are blocked. {app.reviewNote}
        </p>
      )}

      <AppCredentials
        id={app.id}
        type={app.type}
        secretLast4={app.secretLast4}
        isFirstParty={app.isFirstParty}
        appName={app.name}
        redirectUris={app.redirectUris}
      />

      <section>
        <h2 className="mb-3 text-xl text-fg">Add the button</h2>
        <Quickstart clientId={app.id} />
      </section>

      <section>
        <h2 className="mb-3 text-xl text-fg">Settings</h2>
        <AppForm
          appId={app.id}
          initial={{
            name: app.name,
            description: app.description ?? "",
            homepageUrl: app.homepageUrl ?? "",
            logoUrl: app.logoUrl ?? "",
            privacyUrl: app.privacyUrl ?? "",
            termsUrl: app.termsUrl ?? "",
            type: app.type === "PUBLIC" ? "PUBLIC" : "CONFIDENTIAL",
            redirectUris: app.redirectUris,
          }}
        />
      </section>
    </BoardPage>
  );
}
