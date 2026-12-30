import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/shells/app-shell";
import { getCachedAuthUser, getCachedUserProfile, loadShellProfile } from "@/lib/server-cache";
import { isViewerProfile } from "@/lib/viewer";
import { getClientTrust } from "@/lib/trust-server";
import { MotionProvider } from "@/components/ui/motion-provider";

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
