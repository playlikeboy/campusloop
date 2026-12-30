import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppShell } from "@/features/shell/components/app-shell";
import { getCachedAuthUser, getCachedUserProfile, loadShellProfile } from "@/server/platform/server-cache";
import { isViewerProfile } from "@/server/auth/viewer";
import { getClientTrust } from "@/server/auth/trust-server";
import { MotionProvider } from "@/ui/motion-provider";

// Each post page sets its own title, canonical and robots with buildMetadata().
export const metadata: Metadata = {
  title: "Post",
  description: "A post from a student on CampusLoop.",
};

export default async function PostLayout({ children }: { children: React.ReactNode }) {
  const user = await getCachedAuthUser();
  const profile = user ? await getCachedUserProfile(user.id) : null;

  if (user && !profile?.onboardingCompleted) {
    redirect("/onboarding");
  }

  const college = profile?.institution;
  const viewerMode = profile ? await isViewerProfile(profile) : true;

  // The post deck scrolls itself; the shell goes full-bleed so wheel scroll stays on the deck.
  return (
    <AppShell
      trust={await getClientTrust(profile)}
      profile={await loadShellProfile(profile)}
      collegeName={viewerMode ? "Viewer Mode" : (college?.name ?? "Campus")}
      isAdmin={profile?.role === "ADMIN"}
      isViewer={viewerMode}
      fullBleed
    >
      <MotionProvider>{children}</MotionProvider>
    </AppShell>
  );
}
