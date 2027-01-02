import { redirect } from "next/navigation";
import { AgeGate } from "@/features/dating/components/age-gate";
import { PresenceHeartbeat } from "@/features/pwa/components/presence-heartbeat";
import { AppShell } from "@/features/shell/components/app-shell";
import { BoardPage } from "@/features/shell/components/board-page";
import { MatchSubHeader } from "@/features/shell/components/match-sub-header";
import { AppPullToRefresh } from "@/ui/app-pull-to-refresh";
import { currentAgeStatus } from "@/server/dating/dating-age";
import { privateMetadata } from "@/lib/seo";
import { getCachedAuthUser, getCachedUserProfile, loadShellProfile } from "@/server/platform/server-cache";
import { getClientTrust } from "@/server/auth/trust-server";
import { MotionProvider } from "@/ui/motion-provider";

export const metadata = privateMetadata("Campus Match");

export default async function DatingLayout({ children }: { children: React.ReactNode }) {
  const user = await getCachedAuthUser();
  if (!user) {
    redirect("/sign-in?returnTo=/matching");
  }

  const profile = await getCachedUserProfile(user.id);
  if (!profile?.onboardingCompleted) {
    redirect("/onboarding?returnTo=/matching");
  }

  if (profile.role !== "ADMIN") {
    const email = user.primaryEmail;
    if (!email) {
      redirect("/invalid-email");
    }
    const domain = email.split("@")[1]?.toLowerCase();
    if (!domain) {
      redirect("/invalid-email");
    }
  }

  const collegeName = profile.institution?.name;
  const age = await currentAgeStatus(profile);

  return (
    <AppShell
      trust={await getClientTrust(profile)}
      profile={await loadShellProfile(profile)}
      collegeName={collegeName}
      isAdmin={profile.role === "ADMIN"}
    >
      <PresenceHeartbeat />
      <AppPullToRefresh>
        {age === "adult" ? (
          <>
            <MatchSubHeader />
            {/* The swipe deck sizes itself from this column, so it gets a bounded viewport height:
                viewport minus top bar, match sub-header and bottom nav (about 19.5rem on a phone). */}
            <div className="flex min-h-[calc(100dvh-19.5rem-env(safe-area-inset-bottom))] flex-col lg:min-h-[calc(100dvh-14rem)]">
              <MotionProvider>{children}</MotionProvider>
            </div>
          </>
        ) : (
          <BoardPage title="Campus Match" className="max-w-lg">
            <AgeGate status={age} feature="Campus Match" />
          </BoardPage>
        )}
      </AppPullToRefresh>
    </AppShell>
  );
}
