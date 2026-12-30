import { Plus } from "lucide-react";
import Link from "next/link";
import { Button } from "@/ui/button";
import { VerifiedSticker } from "@/ui/stickers";
import { FOUNDING_CAMPUS_GOAL } from "@/lib/colleges/college-prompt";
import type { PublicStats } from "@/server/platform/public-stats";
import { FAQS, HERO, SAFETY_COMPLIANCE, SAFETY_POINTS } from "@/features/landing/lib/landing-copy";
import { FIELD_LINK, LANDING_CONTAINER, PAGE_LINK } from "@/features/landing/lib/landing-shared";

/** Who is here and how it stays safe: a mint field (mint means verified / safe) with one fact per line. */
export function LandingSafety() {
  return (
    <section id="safety" className="bg-verified-subtle text-fg" aria-labelledby="safety-title">
      <div className={`${LANDING_CONTAINER} grid gap-10 py-20 lg:grid-cols-12 lg:gap-8 lg:py-28`}>
        <div className="lg:col-span-5">
          <VerifiedSticker className="-rotate-3" />
          <h2
            id="safety-title"
            className="mt-6 max-w-[13ch] text-balance text-[length:var(--text-display-s)] leading-none"
          >
            Fun needs a few rules
          </h2>
          <p className="mt-6 max-w-[36ch] text-base text-fg-muted">
            {SAFETY_COMPLIANCE}{" "}
            <Link href="/safety" className={PAGE_LINK}>
              How we keep it safe
            </Link>
          </p>
        </div>
        <ul className="divide-y divide-fg/15 border-y border-fg/15 lg:col-span-7">
          {SAFETY_POINTS.map(([title, text]) => (
            <li key={title} className="py-6">
              <h3 className="sticker-caption text-3xl sm:text-4xl">{title}</h3>
              <p className="mt-2 max-w-[52ch] text-pretty text-base text-fg-muted sm:text-lg">{text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Answers stay in the DOM so readers and the FAQPage JSON-LD see the same text. */
export function LandingFaq() {
  return (
    <section id="faq" className={`${LANDING_CONTAINER} py-20 lg:py-28`} aria-labelledby="faq-title">
      <h2 id="faq-title" className="text-balance text-[length:var(--text-display-s)] leading-none text-fg">
        Before you ask
      </h2>
      <div className="mt-8 divide-y divide-border border-y border-border lg:mt-12">
        {FAQS.map(([question, answer]) => (
          <details key={question} className="group lg:grid lg:grid-cols-12 lg:gap-8">
            <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-6 rounded-sm py-5 font-display text-xl font-bold tracking-tight text-fg outline-none hover:text-brand-text focus-visible:ring-2 focus-visible:ring-ring sm:text-2xl lg:col-span-12 [&::-webkit-details-marker]:hidden">
              {question}
              <Plus
                aria-hidden="true"
                className="size-6 shrink-0 text-fg-muted transition-ui group-open:rotate-45 group-open:text-brand-text"
              />
            </summary>
            <p className="max-w-[65ch] pb-6 text-pretty text-base leading-relaxed text-fg-muted sm:text-lg">{answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

/** The door. */
export function LandingClose({ stats }: { stats: PublicStats }) {
  return (
    <section className="story-field" aria-labelledby="join-title">
      <div className={`${LANDING_CONTAINER} py-20 lg:py-28`}>
        <h2
          id="join-title"
          className="max-w-[10ch] text-balance text-[length:var(--text-hero)] leading-[0.88] text-story-field-fg"
        >
          See you in there
        </h2>
        <p className="mt-7 max-w-[44ch] text-pretty text-[length:var(--text-lead)] leading-snug text-story-field-muted">
          Nobody from your college yet? Somebody has to go first. Join, share your invite link, and {FOUNDING_CAMPUS_GOAL}{" "}
          classmates start your campus.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
          <Button asChild size="lg" variant="onField">
            <Link href="/sign-up">{HERO.cta}</Link>
          </Button>
          <Link href="/sign-in" className={FIELD_LINK}>
            Already in? Log in
          </Link>
          <Link href="/download" className={FIELD_LINK}>
            Android app
          </Link>
        </div>
        {stats.students !== null && (
          <p className="mt-5 text-sm text-story-field-muted">
            {stats.students.toLocaleString("en")} verified students are already here.
          </p>
        )}
      </div>
    </section>
  );
}
