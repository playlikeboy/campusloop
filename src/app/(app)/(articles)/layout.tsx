import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppShell } from "@/features/shell/components/app-shell";
import { getCachedAuthUser, getCachedUserProfile, loadShellProfile } from "@/server/platform/server-cache";
import { isViewerProfile } from "@/server/auth/viewer";
import { getClientTrust } from "@/server/auth/trust-server";

// Only the title template lives here. Each page sets its own canonical and
// robots, so the editor and dashboard never inherit the public /articles URL.
export const metadata: Metadata = {
  title: { default: "Articles", template: "%s · CampusLoop" },
};

/** Articles are public: signed-out readers get the shell with a Sign in action. */
export default async function ArticlesLayout({ children }: { children: React.ReactNode }) {
  const user = await getCachedAuthUser();
  const profile = user ? await getCachedUserProfile(user.id) : null;

  if (user && profile && !profile.onboardingCompleted) {
    redirect("/onboarding");
  }

  const viewerMode = profile ? await isViewerProfile(profile) : false;

  return (
    <AppShell
      trust={await getClientTrust(profile)}
      profile={await loadShellProfile(profile)}
      collegeName={viewerMode ? "Viewer Mode" : (profile?.institution?.name ?? undefined)}
      isAdmin={profile?.role === "ADMIN"}
      isViewer={viewerMode}
    >
      {children}
    </AppShell>
  );
}
