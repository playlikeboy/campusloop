"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/ui/button";
import { GoogleMark } from "./google-mark";

/** The auth SDK is about 400 KB, so it loads on its own after the page is usable. */
const loadAuthClient = () => import("@/lib/account/hexclave-client");

interface GoogleButtonProps {
  /** Where to land afterwards. Leave out on the auth pages, where the cl_return_to cookie decides. */
  returnTo?: string;
  /** Fetch the SDK shortly after the page loads, so the tap opens Google faster. For the auth pages. */
  preload?: boolean;
  onStart?: () => void;
  className?: string;
}

/** One tap to join or sign in with Google. Shows at once; the SDK is fetched on its own. */
export function GoogleButton({ returnTo, preload = false, onStart, className }: GoogleButtonProps) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!preload) return;
    const timer = window.setTimeout(() => {
      loadAuthClient().catch(() => {}); // The tap below tries again and reports it.
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [preload]);

  // Coming back from Google with the browser's back button restores this page as it was: still loading.
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => e.persisted && setBusy(false);
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  async function start() {
    setBusy(true);
    onStart?.();
    try {
      const { hexclaveClientApp } = await loadAuthClient();
      await hexclaveClientApp.signInWithOAuth("google", returnTo ? { returnTo } : undefined);
    } catch {
      setBusy(false);
      toast.error("Google sign-in didn't open. Try your email instead.");
    }
  }

  return (
    <Button size="lg" className={className} onClick={start} loading={busy}>
      {!busy && <GoogleMark />}
      Continue with Google
    </Button>
  );
}
