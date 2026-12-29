"use client";

import { Mail } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { isInAppBrowser } from "@/lib/in-app-browser";
import { AuthFormSkeleton } from "./auth-form-skeleton";
import { GoogleButton } from "./google-button";

const SdkAuthForm = dynamic(() => import("./sdk-auth-form"), {
  ssr: false,
  loading: () => <AuthFormSkeleton />,
});

/**
 * Two choices that show with the page: Google, or everything else. The full
 * SDK form used to be the only way in and took about 10 seconds to appear on a
 * phone. Browsers inside other apps get the form at once, because Google
 * refuses to sign in there.
 */
export function AuthOptions({ mode }: { mode: "sign-in" | "sign-up" }) {
  const [showForm, setShowForm] = useState(false);
  const [inApp, setInApp] = useState(false);

  useEffect(() => {
    if (!isInAppBrowser(navigator.userAgent)) return;
    setInApp(true);
    setShowForm(true);
  }, []);

  return (
    <div className="space-y-3">
      {!inApp && <GoogleButton preload className="w-full" />}
      {showForm ? (
        <SdkAuthForm mode={mode} />
      ) : (
        <Button variant="outline" size="lg" className="w-full" onClick={() => setShowForm(true)}>
          <Mail aria-hidden="true" />
          Use email or another account
        </Button>
      )}
    </div>
  );
}
