import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { StatusScreen } from "@/features/shell/components/status-screen";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { privateMetadata } from "@/lib/seo";

export const metadata: Metadata = privateMetadata("Your account needs an email");

export default async function InvalidEmailPage() {
  const user = await hexclaveServerApp.getUser();
  if (!user) {
    redirect("/");
  }
  return (
    <main className="flex min-h-svh flex-col bg-bg text-fg">
      <StatusScreen
        sticker="@"
        title="Your account needs an email"
        description="This account has no email address, so we can't finish setting it up. Sign out, then join with an email. Your college email also gets you the verified badge."
        action={
          <SignOutButton buttonVariant="primary">
            <span>Sign out and use an email</span>
          </SignOutButton>
        }
        secondary={
          <Link
            href="/help"
            className="rounded-sm font-semibold text-brand-text underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Get help
          </Link>
        }
      />
    </main>
  );
}
