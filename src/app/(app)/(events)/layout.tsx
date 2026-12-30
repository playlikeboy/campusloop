import { FirstVisitNotificationPrompt } from "@/components/notifications/first-visit-notification-prompt";
import { AppShell } from "@/components/shells/app-shell";
import { getCachedAuthUser, getCachedUserProfile, loadShellProfile } from "@/lib/server-cache";
import { isViewerProfile } from "@/lib/viewer";
import { getClientTrust } from "@/lib/trust-server";

export default async function EventsLayout({ children }: { children: React.ReactNode }) {
  const user = await getCachedAuthUser();
  const profile = user ? await getCachedUserProfile(user.id) : null;
  const college = profile?.institution;
  const viewerMode = profile ? await isViewerProfile(profile) : true;

  return (
    <AppShell
      trust={await getClientTrust(profile)}
      profile={await loadShellProfile(profile)}
      collegeName={viewerMode ? "Viewer Mode" : (college?.name ?? "CampusLoop")}
      isAdmin={profile?.role === "ADMIN"}
      isViewer={viewerMode}
    >
      {children}
      <FirstVisitNotificationPrompt />
    </AppShell>
  );
}
