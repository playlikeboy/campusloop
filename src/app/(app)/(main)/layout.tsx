import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FirstVisitNotificationPrompt } from "@/features/notifications/components/first-visit-notification-prompt";
import { AppShell } from "@/features/shell/components/app-shell";
import { getCachedAuthUser, getCachedUserProfile, loadShellProfile } from "@/server/platform/server-cache";
import { isViewerProfile } from "@/server/auth/viewer";
import { getClientTrust } from "@/server/auth/trust-server";
import { MotionProvider } from "@/ui/motion-provider";

export const metadata: Metadata = {
  // A plain string here would drop the root "%s · CampusLoop" template for every child page.
  title: { default: "Your campus feed", template: "%s · CampusLoop" },
  description: "Posts, polls and confessions from verified students at your college.",
  openGraph: {
    title: "CampusLoop | Your campus feed",
    description: "Posts, polls and confessions from verified students at your college.",
    url: "https://campusloop.space/feeds",
    siteName: "CampusLoop",
    images: [{ url: "https://campusloop.space/og-image.png", width: 1200, height: 630, alt: "CampusLoop" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "CampusLoop | Your campus feed",
    description: "Posts, polls and confessions from verified students at your college.",
    images: ["https://campusloop.space/og-image.png"],
  },
};

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  const user = await getCachedAuthUser();
  const profile = user ? await getCachedUserProfile(user.id) : null;

  if (user && !profile?.onboardingCompleted) redirect("/onboarding");

  const college = profile?.institution;
  const viewerMode = profile ? await isViewerProfile(profile) : true;

  return (
    <AppShell
      trust={await getClientTrust(profile)}
      profile={await loadShellProfile(profile)}
      collegeName={viewerMode ? "Viewer Mode" : (college?.name ?? "Campus")}
      isAdmin={profile?.role === "ADMIN"}
      isViewer={viewerMode}
    >
      <MotionProvider>{children}</MotionProvider>
      <FirstVisitNotificationPrompt />
    </AppShell>
  );
}
