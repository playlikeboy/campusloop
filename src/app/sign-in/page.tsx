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
  title: "Sign in",
  description: "Sign in to CampusLoop with the email you joined with.",
  path: "/sign-in",
  noindex: true,
});

export default async function SignInPage({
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
  if (user) {
    redirect(cleanReturnTo || "/feeds");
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
        mode="sign-in"
        returnTo={cleanReturnTo || undefined}
        collegeHint={collegeHint}
        course={course}
      />
    </>
  );
}
