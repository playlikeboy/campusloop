import { AcademicsSwitch } from "@/features/courses/components/academics-switch";
import { FirstVisitNotificationPrompt } from "@/features/notifications/components/first-visit-notification-prompt";
import { AppShell } from "@/features/shell/components/app-shell";
import { getCachedAuthUser, getCachedUserProfile, loadShellProfile } from "@/server/platform/server-cache";
import { isViewerProfile } from "@/server/auth/viewer";
import { getClientTrust } from "@/server/auth/trust-server";

/** Academics is browsable signed out; the shell shows Sign in instead of the profile. */
export default async function AcademicsLayout({ children }: { children: React.ReactNode }) {
  const user = await getCachedAuthUser();
  const profile = user ? await getCachedUserProfile(user.id) : null;
  const signedIn = Boolean(profile?.onboardingCompleted);
  const viewerMode = signedIn && profile ? await isViewerProfile(profile) : false;

  return (
    <AppShell
      trust={await getClientTrust(signedIn ? profile : null)}
      profile={signedIn ? await loadShellProfile(profile) : undefined}
      collegeName={viewerMode ? "Viewer Mode" : (profile?.institution?.name ?? undefined)}
      isAdmin={profile?.role === "ADMIN"}
      isViewer={viewerMode}
    >
      <AcademicsSwitch />
      {children}
      {/* Self-gates on the session cookie, so it also works on the static signed-out snapshots. */}
      <FirstVisitNotificationPrompt />
    </AppShell>
  );
}
