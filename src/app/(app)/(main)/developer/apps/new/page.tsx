import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BoardPage } from "@/features/shell/components/board-page";
import { AppForm } from "@/features/oauth/components/app-form";
import { privateMetadata } from "@/lib/seo";
import { getCachedAuthUser } from "@/server/platform/server-cache";

export const dynamic = "force-dynamic";

export const metadata: Metadata = privateMetadata("Register an app");

export default async function NewOauthAppPage() {
  const user = await getCachedAuthUser().catch(() => null);
  if (!user) redirect("/sign-in?returnTo=/developer/apps/new");
  return (
    <BoardPage
      loose
      title="Register an app"
      description="Get a client ID for Login with CampusLoop. Sign-in, name, photo and the verified-student check work as soon as you create it."
      back={{ href: "/developer", label: "Back to developer settings" }}
      className="max-w-5xl"
    >
      <AppForm />
    </BoardPage>
  );
}
