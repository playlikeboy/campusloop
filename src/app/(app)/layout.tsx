import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PresenceHeartbeat } from "@/features/pwa/components/presence-heartbeat";
import { MaintenanceBanner } from "@/features/shell/components/maintenance-banner";
import { AppPullToRefresh } from "@/ui/app-pull-to-refresh";
import { getCachedAuthUser, getCachedUserProfile } from "@/server/platform/server-cache";
import { checkProfileAccess } from "@/server/auth/user-sanctions";

/**
 * Default for everything behind auth: stay out of search indexes.
 * Public, indexable surfaces (post/[id], college/[id], colleges,
 * communities, hashtag/[tag], branch/[slug], …) explicitly opt back in
 * with `robots: { index: true }` in their own metadata.
 */
export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AppRootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCachedAuthUser();

  if (user) {
    const profile = await getCachedUserProfile(user.id);

    if (profile?.role !== "ADMIN") {
      const email = user.primaryEmail;
      if (!email) {
        redirect("/invalid-email");
      }
      const domain = email.split("@")[1]?.toLowerCase();
      if (!domain) {
        redirect("/invalid-email");
      }
    }

    // Banned or suspended by an admin: show why instead of the app.
    if (profile && profile.status !== "ACTIVE") {
      const access = await checkProfileAccess(profile);
      if (!access.ok) return <AccountBlocked message={access.message} />;
    }
  }

  return (
    <>
      {user && <PresenceHeartbeat />}
      <MaintenanceBanner />
      <AppPullToRefresh>{children}</AppPullToRefresh>
    </>
  );
}

function AccountBlocked({ message }: { message: string }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg px-6">
      <div className="max-w-sm space-y-3 text-center">
        <h1 className="text-xl text-fg">Account restricted</h1>
        <p className="text-sm text-fg-muted">{message}</p>
        <p className="text-sm text-fg-muted">
          Think this is a mistake? Write to{" "}
          <a href="mailto:support@campusloop.space" className="font-medium text-brand-text underline">
            support@campusloop.space
          </a>
          .
        </p>
        {/* A full page load, so signing out never runs from a prefetch or a cached route. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/logout" className="inline-block text-sm font-medium text-fg underline">
          Sign out
        </a>
      </div>
    </main>
  );
}
