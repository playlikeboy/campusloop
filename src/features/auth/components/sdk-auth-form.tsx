"use client";

import { HexclaveProvider, HexclaveTheme, SignIn, SignUp } from "@hexclave/next";
import { type ReactNode, Suspense, useEffect, useRef, useState } from "react";
import { hexclaveClientApp } from "@/lib/account/hexclave-client";
import { AuthFormSkeleton } from "./auth-form-skeleton";
import { AUTH_THEME } from "@/features/auth/lib/auth-theme";

/**
 * The Hexclave form renders nothing (it does not suspend) while it fetches the
 * project's sign-in settings, which left a blank gap for ~3 s on mobile. Show
 * the skeleton until the form has put a field or button on the page.
 */
function SdkFormWithSkeleton({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const hasForm = () => Boolean(el.querySelector("form, input, button"));
    if (hasForm()) {
      setReady(true);
      return;
    }
    const observer = new MutationObserver(() => {
      if (hasForm()) {
        setReady(true);
        observer.disconnect();
      }
    });
    observer.observe(el, { childList: true, subtree: true });
    // Never leave the skeleton up for good if the SDK renders something unexpected.
    const timeout = window.setTimeout(() => setReady(true), 15_000);
    return () => {
      observer.disconnect();
      window.clearTimeout(timeout);
    };
  }, []);

  return (
    <>
      {!ready && <AuthFormSkeleton />}
      <div ref={ref}>{children}</div>
    </>
  );
}

/**
 * The auth SDK's own form: email, GitHub, Microsoft and passkey. Only ever
 * loaded with next/dynamic, because the SDK is about 400 KB. It brings its own
 * provider, so the root layout does not have to.
 */
export default function SdkAuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  return (
    <HexclaveProvider app={hexclaveClientApp}>
      <HexclaveTheme theme={AUTH_THEME}>
        <Suspense fallback={<AuthFormSkeleton />}>
          <SdkFormWithSkeleton>
            {mode === "sign-in" ? <SignIn fullPage={false} /> : <SignUp fullPage={false} />}
          </SdkFormWithSkeleton>
        </Suspense>
      </HexclaveTheme>
    </HexclaveProvider>
  );
}
