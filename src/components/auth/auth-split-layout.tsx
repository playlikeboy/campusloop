"use client";

import { BookOpen, Building2 } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { BrandLogo } from "@/components/ui/brand-logo";
import { VerifiedSticker } from "@/components/ui/stickers";
import { SOCIAL_LINKS } from "@/constants/social";
import { returnToCookie } from "@/lib/return-to";
import type { ReturnToCourse } from "@/lib/return-to-course";
import { AuthOptions } from "./auth-options";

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
            <AuthOptions mode={mode} />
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
