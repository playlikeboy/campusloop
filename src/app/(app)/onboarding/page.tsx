import { eq, like } from "drizzle-orm";
import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { BrandLogo } from "@/ui/brand-logo";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { getDb } from "@/server/db";
import { institutionDomains, institutions, userProfiles } from "@/server/db/schema";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { sanitizeReturnTo } from "@/lib/account/auth-redirect";
import { getTasteQuizPosts } from "@/server/growth/taste-quiz";
import { getPlatformFlags } from "@/server/platform/platform-flags";
import { findWhitelistedDomain } from "@/server/colleges/institutions";
import { INVITE_COOKIE, pickInviter, REF_COOKIE } from "@/lib/referrals/invite";
import { readReturnToCookie, RETURN_TO_COOKIE } from "@/lib/account/return-to";
import { getReturnToCourse } from "@/server/courses/return-to-course";
import { privateMetadata } from "@/lib/seo";
import { classifyEmailDomain } from "@/lib/account/trust";
import { freeUsername, usernameBase } from "@/lib/account/usernames";
import { OnboardingForm } from "@/features/onboarding/components/onboarding-form";

export const metadata: Metadata = privateMetadata("Set up your profile");

/** A handle from the email name that nobody has yet, so most people can just press the button. */
async function suggestUsername(emailName: string): Promise<string> {
  const base = usernameBase(emailName);
  const rows = await getDb()
    .select({ username: userProfiles.username })
    .from(userProfiles)
    // "_" is a wildcard in LIKE; a few extra matches do no harm here.
    .where(like(userProfiles.username, `${base}%`))
    .limit(500)
    .catch(() => []);
  return freeUsername(
    base,
    rows.map((row) => row.username)
  );
}

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams?: Promise<{ returnTo?: string }>;
}) {
  // The query wins; the cl_return_to cookie set on the auth page covers OAuth
  // and the SDK's fixed afterSignUp URL, which drop the query. The onboarding
  // action clears the cookie once it is used.
  const cookieStore = await cookies();
  const returnTo =
    sanitizeReturnTo((await searchParams)?.returnTo) ?? readReturnToCookie(cookieStore.get(RETURN_TO_COOKIE)?.value);
  // Shown in "Who invited you?", so the new member sees (and can fix) who gets the invite.
  const invitedBy = pickInviter(cookieStore.get(INVITE_COOKIE)?.value, cookieStore.get(REF_COOKIE)?.value);
  const user = await hexclaveServerApp.getUser();

  if (!user) {
    redirect(returnTo ? `/sign-in?returnTo=${encodeURIComponent(returnTo)}` : "/sign-in");
  }

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });

  if (profile?.onboardingCompleted) {
    redirect(returnTo || "/feeds");
  }

  // New accounts are paused from /admin/settings. Existing profiles still finish.
  if (!profile && !(await getPlatformFlags()).signupsOpen) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-6">
        <div className="max-w-sm space-y-3 text-center">
          <BrandLogo />
          <h1 className="text-xl text-fg">Sign-ups are paused</h1>
          <p className="text-sm text-fg-muted">
            CampusLoop is not taking new members for a short while. Please try again later.
          </p>
          <SignOutButton />
        </div>
      </main>
    );
  }

  const email = user.primaryEmail || "";
  const rawEmailUser = email.split("@")[0] || "";
  const emailDomain = email.split("@")[1]?.toLowerCase() || "";
  const whitelistedDomain = emailDomain
    ? (await findWhitelistedDomain(emailDomain)) ||
      (await db.query.institutionDomains.findFirst({
        where: eq(institutionDomains.domain, emailDomain),
      }))
    : null;
  // Mirrors the server action: without a confirmed college address the student
  // joins as an unverified member and picks their college in the form.
  const memberMode = !whitelistedDomain || !user.primaryEmailVerified;

  // Name from the email: e.g. "shaswat.raj" -> "Shaswat Raj", "aarav_sharma" -> "Aarav Sharma"
  function parseNameFromEmail(raw: string): string {
    const parts = raw
      .replace(/[0-9]+/g, " ")
      .split(/[._\-+ ]+/)
      .filter((p) => p.length > 0)
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase());

    if (parts.length > 0) {
      return parts.join(" ");
    }
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }

  const extractedName = parseNameFromEmail(rawEmailUser);
  const initialDisplayName = (user as { name?: string }).name || profile?.displayName || extractedName || "";
  const initialUsername = profile?.username || (await suggestUsername(rawEmailUser));
  const initialAvatarUrl = profile?.avatarUrl || (user as { picture?: string }).picture || "";

  // The college comes from the email domain, so the student never has to pick it.
  const campusId = !memberMode && whitelistedDomain ? whitelistedDomain.institutionId : null;
  const campus = campusId
    ? await db.query.institutions.findFirst({
        where: eq(institutions.id, campusId),
        columns: { name: true },
      })
    : null;
  const course = await getReturnToCourse(returnTo);
  // Course arrivals skip the taste swipe, so don't load it for them.
  const quizPosts = course ? [] : await getTasteQuizPosts(campusId).catch(() => []);

  return (
    <main className="min-h-svh bg-bg text-fg">
      <div className="mx-auto w-full max-w-xl px-[var(--gutter)]">
        <header className="flex items-center justify-between gap-3 py-3">
          <BrandLogo size="sm" href="" />
          {/* Signing in with the wrong address is the usual reason to leave, so show it and offer a way out. */}
          <div className="flex min-w-0 items-center gap-2">
            {email && (
              <span className="hidden max-w-56 truncate text-sm text-fg-muted sm:inline" title={email}>
                {email}
              </span>
            )}
            <SignOutButton className="shrink-0" />
          </div>
        </header>

        {memberMode && !course && (
          <p className="mb-3 flex gap-3 rounded-lg bg-brand-subtle p-4 text-sm text-fg">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-text" aria-hidden="true" />
            <span>
              {classifyEmailDomain(email) === "college"
                ? "Your college email isn't confirmed yet, so you'll join as an unverified member."
                : "You signed up without a college email, so you'll join your college as an unverified member."}{" "}
              Verify later with your college email or the GitHub Student Developer Pack to get the verified badge and
              unlock everything.
            </span>
          </p>
        )}

        <OnboardingForm
          variant={memberMode ? "member" : "student"}
          initialDisplayName={initialDisplayName}
          initialUsername={initialUsername}
          initialAvatarUrl={initialAvatarUrl}
          collegeName={campus?.name ?? null}
          quizPosts={quizPosts}
          returnTo={returnTo}
          course={course}
          initialInvitedBy={invitedBy}
        />
      </div>
    </main>
  );
}
