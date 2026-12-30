import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthSplitLayout } from "@/features/auth/components/auth-split-layout";
import { AuthStateCleaner } from "@/features/auth/components/auth-state-cleaner";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { sanitizeReturnTo } from "@/lib/account/auth-redirect";
import { safeReturnTo } from "@/lib/account/return-to";
import { getReturnToCourse } from "@/server/courses/return-to-course";
import { getInstitutionAllowedDomains } from "@/server/colleges/institutions";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Join CampusLoop",
  description:
    "Create your free CampusLoop account with any email and see what students at your college are posting.",
  path: "/sign-up",
});

export default async function SignUpPage({
  searchParams,
}: {
  searchParams?: Promise<{
    returnTo?: string;
    redirect?: string;
    after_auth_return_to?: string;
    college?: string;
    domain?: string;
  }>;
}) {
  const params = await searchParams;
  const rawTarget = params?.returnTo || params?.redirect || params?.after_auth_return_to;
  // Paths only: absolute URLs are dropped here so the cl_return_to cookie never holds one.
  const cleanReturnTo = safeReturnTo(sanitizeReturnTo(rawTarget));

  // If user is already authenticated, send them straight to destination or feeds
  const user = await hexclaveServerApp.getUser();
  // Through /onboarding, which forwards finished profiles to the return path:
  // a signed-in account without a profile would otherwise bounce between a
  // course gate and this page.
  if (user) {
    redirect(cleanReturnTo ? `/onboarding?returnTo=${encodeURIComponent(cleanReturnTo)}` : "/feeds");
  }

  const collegeParam = params?.college;
  let collegeHint: string | undefined;

  if (collegeParam) {
    const { institution } = await getInstitutionAllowedDomains(collegeParam);
    collegeHint = institution ? institution.name : collegeParam;
  }

  const course = await getReturnToCourse(cleanReturnTo);

  return (
    <>
      <AuthStateCleaner />
      <AuthSplitLayout
        mode="sign-up"
        returnTo={cleanReturnTo || undefined}
        collegeHint={collegeHint}
        course={course}
      />
    </>
  );
}
