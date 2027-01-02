import { ShieldX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ConsentCard } from "@/features/oauth/components/consent-card";
import { checkAuthorizeRequest, errorRedirect, successRedirect } from "@/server/oauth/authorize";
import { grantCovers } from "@/server/oauth/policy";
import { createCode, getActiveGrant, upsertGrant } from "@/server/oauth/store";
import { privateMetadata } from "@/lib/seo";
import { getCachedSessionUser, getCachedUserProfile } from "@/server/platform/server-cache";
import { isCollegeVerifiedUser } from "@/lib/account/user-verification";
import { decideAuthorization } from "@/server/oauth/authorize-actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = privateMetadata("Sign in with CampusLoop");

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type ProblemProps = { title: string; message: string; action?: { href: string; label: string } };

function Problem({ title, message, action }: ProblemProps) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg px-4">
      <div className="w-full max-w-md rounded-xl border border-border bg-surface p-6 text-center">
        <ShieldX className="mx-auto size-10 text-danger" aria-hidden />
        <h1 className="mt-3 text-2xl text-fg">{title}</h1>
        <p className="mt-2 text-sm text-fg-muted">{message}</p>
        <Link
          href={action?.href ?? "/feeds"}
          className="mt-5 inline-flex h-11 items-center rounded-full bg-surface-muted px-5 text-sm font-semibold text-fg transition-ui hover:bg-surface-sunken"
        >
          {action?.label ?? "Go to CampusLoop"}
        </Link>
      </div>
    </main>
  );
}

/** OAuth 2.0 / OIDC authorization endpoint with the consent screen. */
type AuthorizeResult =
  | ({ kind: "problem" } & ProblemProps)
  | { kind: "consent"; props: React.ComponentProps<typeof ConsentCard> };

async function resolveAuthorize(searchParams: Props["searchParams"]): Promise<AuthorizeResult> {
  try {
    const raw = await searchParams;
    const params = new URLSearchParams(
      Object.entries(raw).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []))
    );
    const query = params.toString();
    const self = `/oauth/authorize?${query}`;

    const check = await checkAuthorizeRequest(params);
    if (check.kind === "fatal")
      return { kind: "problem", title: "Can't sign you in", message: check.message };
    if (check.kind === "error") redirect(check.redirectTo);

    const user = await getCachedSessionUser().catch(() => null);
    if (!user) {
      if (check.prompt === "none")
        redirect(
          errorRedirect(
            check.redirectUri,
            "login_required",
            "The user is not signed in to CampusLoop",
            check.state
          )
        );
      redirect(`/sign-in?returnTo=${encodeURIComponent(self)}`);
    }
    const profile = await getCachedUserProfile(user.id).catch(() => null);
    if (!profile || !profile.onboardingCompleted) {
      return {
        kind: "problem",
        title: "Finish setting up CampusLoop",
        message: "Complete your CampusLoop profile first. We bring you back here to sign in to the app.",
        action: { href: `/onboarding?returnTo=${encodeURIComponent(self)}`, label: "Finish my profile" },
      };
    }

    // Skip the screen when the app is first-party or the student already agreed to these scopes.
    const grant = await getActiveGrant(check.client.id, profile.id);
    const preApproved = Boolean(
      (check.client.isFirstParty && check.prompt !== "consent") ||
        (grant && grantCovers(grant.scopes, check.scopes))
    );
    if (preApproved && check.prompt !== "consent") {
      await upsertGrant(check.client.id, profile.id, check.scopes);
      const code = await createCode({
        client: check.client,
        profileId: profile.id,
        redirectUri: check.redirectUri,
        scopes: check.scopes,
        codeChallenge: check.codeChallenge,
        nonce: check.nonce,
      });
      redirect(successRedirect(check.redirectUri, code, check.state));
    }
    if (check.prompt === "none")
      redirect(
        errorRedirect(
          check.redirectUri,
          "consent_required",
          "The user has not approved this app yet",
          check.state
        )
      );

    let redirectHost = check.redirectUri;
    try {
      redirectHost = new URL(check.redirectUri).host || check.redirectUri;
    } catch {}

    return {
      kind: "consent",
      props: {
        client: check.client,
        scopes: check.scopes,
        redirectHost: redirectHost,
        request: query,
        account: {
          displayName: profile.displayName || profile.username || "Student",
          username: profile.username || "student",
          avatarUrl: profile.avatarUrl || null,
          verified: isCollegeVerifiedUser(profile),
        },
        switchHref: `/logout?returnTo=${encodeURIComponent(self)}`,
        action: decideAuthorization,
      },
    };
  } catch (error: any) {
    if (error?.digest?.startsWith("NEXT_REDIRECT")) {
      throw error;
    }
    console.error("[OAuth Authorize Error]:", error);
    return {
      kind: "problem",
      title: "Can't complete sign in",
      message: "Something went wrong on our side. Go back to the app and try signing in again.",
    };
  }
}

export default async function AuthorizePage({ searchParams }: Props) {
  const result = await resolveAuthorize(searchParams);
  if (result.kind === "problem") {
    return <Problem title={result.title} message={result.message} action={result.action} />;
  }
  return <ConsentCard {...result.props} />;
}
