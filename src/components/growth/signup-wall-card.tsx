"use client";

import { Lock, Mail } from "lucide-react";
import Link from "next/link";
import { GoogleButton } from "@/components/auth/google-button";
import { Button } from "@/components/ui/button";
import { Sticker } from "@/components/ui/stickers";
import { trackSignupWallCta } from "@/lib/analytics/ga4";

/**
 * The card a signed-out visitor sees after the preview posts. Google is the
 * default, one-tap way in; email is the other.
 */
export function SignupWallCard({
  placement,
  returnTo,
}: {
  placement: "feeds" | "confessions";
  returnTo: string;
}) {
  const what = placement === "confessions" ? "confession" : "post";

  return (
    <Sticker pop className="mx-3 my-4 space-y-4 p-5 sm:mx-0">
      <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-fg-muted">
        <Lock className="size-4" aria-hidden="true" />
        Free to join
      </p>
      <h2 className="sticker-caption text-3xl text-fg">See what your college is saying</h2>
      <p className="text-base text-fg-muted">
        Join free with any email to read every {what}, vote and post. Verified students get a badge. Your
        name never shows on a confession.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <GoogleButton
          className="flex-1"
          returnTo={returnTo}
          onStart={() => trackSignupWallCta(placement, "google")}
        />
        <Button asChild size="lg" variant="outline" className="flex-1">
          <Link
            href={`/join?returnTo=${encodeURIComponent(returnTo)}`}
            onClick={() => trackSignupWallCta(placement, "email")}
          >
            <Mail aria-hidden="true" />
            Use email
          </Link>
        </Button>
      </div>
    </Sticker>
  );
}
