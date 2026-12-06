"use client";

import { HexclaveTheme, SignIn, SignUp } from "@hexclave/next";
import { BookOpen, Building2 } from "lucide-react";
import Link from "next/link";
import { type ReactNode, Suspense, useEffect, useRef, useState } from "react";
import { BrandLogo } from "@/components/ui/brand-logo";
import { Skeleton } from "@/components/ui/skeleton";
import { VerifiedSticker } from "@/components/ui/stickers";
import { SOCIAL_LINKS } from "@/constants/social";
import { returnToCookie } from "@/lib/return-to";
import type { ReturnToCourse } from "@/lib/return-to-course";
import { AUTH_THEME } from "./auth-theme";

interface AuthSplitLayoutProps {
  mode: "sign-in" | "sign-up";
  returnTo?: string;
  collegeHint?: string;
  /** Set when returnTo is a course or lecture page. */
  course?: ReturnToCourse | null;
}

const COPY = {
  "sign-in": {
    title: "Welcome back",
    lead: "Sign in with the email you joined with.",
    switchText: "New here?",
    switchLabel: "Create an account",
  },
  "sign-up": {
    title: "Join your campus",
    lead: "Any email works. Use your college email and you get the verified badge too.",
    switchText: "Already have an account?",
    switchLabel: "Sign in",
  },
} as const;

/** Copy for someone who came from a course page. */
function courseCopy(mode: "sign-in" | "sign-up", title: string | null) {
  const what = title ?? "learning";
  return mode === "sign-up"
    ? { title: "Create your free account", lead: `Create a free account to start ${what}. Your progress is saved.` }
    : { title: "Welcome back", lead: `Sign in to continue ${what}. Your progress is saved.` };
}

const TEXT_LINK =
  "font-semibold text-brand-text underline underline-offset-4 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Same shape as the SDK form (provider buttons, divider, tabs, email field, button), so nothing jumps when it loads. */
function AuthLoadingSkeleton() {
  return (
    <div className="space-y-3 py-1" role="status" aria-label="Loading sign-in options">
      {["github", "google", "microsoft", "passkey"].map((key) => (
        <Skeleton key={key} className="h-[49px] rounded-md" />
      ))}
      <Skeleton className="mx-auto my-4 h-3 w-28" />
      <Skeleton className="h-11 rounded-full" />
      <Skeleton className="h-3 w-12" />
      <Skeleton className="h-11 rounded-md" />
      <Skeleton className="h-11 rounded-full" />
    </div>
  );
}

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
      {!ready && <AuthLoadingSkeleton />}
      <div ref={ref}>{children}</div>
    </>
  );
}

/** Sign-in and sign-up: a violet story panel on wide screens, a calm form everywhere. */
export function AuthSplitLayout({ mode, returnTo, collegeHint, course }: AuthSplitLayoutProps) {
  const copy = course ? { ...COPY[mode], ...courseCopy(mode, course.title) } : COPY[mode];

  // The returnTo query parameter is lost on OAuth round trips and on the hop to
  // /onboarding, so keep it in a short-lived cookie that onboarding and
  // /auth/continue read and clear.
  useEffect(() => {
    if (!returnTo) return;
    document.cookie = returnToCookie(returnTo, window.location.protocol === "https:");
  }, [returnTo]);

  const oppositeMode = mode === "sign-in" ? "sign-up" : "sign-in";
  const oppositeHref = returnTo
    ? `/${oppositeMode}?returnTo=${encodeURIComponent(returnTo)}`
    : `/${oppositeMode}`;

  return (
    <main className="grid min-h-svh w-full bg-bg text-fg lg:grid-cols-2">
      <aside
        className="story-field hidden flex-col justify-center gap-8 px-12 py-16 lg:flex"
        aria-hidden="true"
      >
        <p className="sticker-caption max-w-[10ch] text-7xl text-story-field-fg">
          Your campus. Only your campus.
        </p>
        <VerifiedSticker className="sticker-pop self-start -rotate-3" />
      </aside>

      <div className="flex w-full flex-col items-center justify-center px-[var(--gutter)] py-10">
        <div className="w-full max-w-[400px]">
          <BrandLogo size="md" href="/" />
          <h1 id="auth-title" className="mt-8 text-3xl text-fg">
            {copy.title}
          </h1>
          <p className="mt-2 text-base text-fg-muted">{copy.lead}</p>

          {course?.title && (
            <p className="mt-4 inline-flex max-w-full items-center gap-2 rounded-full bg-brand-subtle px-3 py-1.5 text-sm font-medium text-brand-text">
              <BookOpen className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate">
                Course: <strong className="font-semibold">{course.title}</strong>
              </span>
            </p>
          )}

          {collegeHint && (
            <p className="mt-4 inline-flex max-w-full items-center gap-2 rounded-full bg-brand-subtle px-3 py-1.5 text-sm font-medium text-brand-text">
              <Building2 className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate">
                Joining <strong className="font-semibold">{collegeHint}</strong>
              </span>
            </p>
          )}

          <div className="hexclave-auth-scope mt-6 w-full min-w-0">
            <HexclaveTheme theme={AUTH_THEME}>
              <Suspense fallback={<AuthLoadingSkeleton />}>
                <SdkFormWithSkeleton>
                  {mode === "sign-in" ? <SignIn fullPage={false} /> : <SignUp fullPage={false} />}
                </SdkFormWithSkeleton>
              </Suspense>
            </HexclaveTheme>
          </div>

          <p className="mt-6 text-sm text-fg-muted">
            {copy.switchText}{" "}
            <Link href={oppositeHref} className={TEXT_LINK}>
              {copy.switchLabel}
            </Link>
          </p>

          <p className="mt-8 border-t border-border pt-4 text-sm text-fg-muted">
            Stuck?{" "}
            <a
              href={SOCIAL_LINKS.instagram.url}
              target="_blank"
              rel="noopener noreferrer"
              className={TEXT_LINK}
            >
              Message us on Instagram
            </a>
          </p>
        </div>
      </div>
    </main>
  );
}
