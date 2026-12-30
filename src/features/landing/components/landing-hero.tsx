import Link from "next/link";
import { LocalNumber } from "@/ui/local-date";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import type { PublicStats } from "@/server/platform/public-stats";
import { HERO } from "@/features/landing/lib/landing-copy";
import { LandingPile } from "./landing-pile";
import { FIELD_LINK, LANDING_CONTAINER } from "@/features/landing/lib/landing-shared";

/** First viewport: what this is and how to get in on one side, a pile of campus stickers on the other. */
export function LandingHero({ stats }: { stats: PublicStats }) {
  return (
    <section className="story-field overflow-x-clip" aria-labelledby="hero-title">
      <div
        className={`${LANDING_CONTAINER} grid gap-12 pt-8 pb-14 sm:pt-12 lg:grid-cols-12 lg:items-center lg:gap-8 lg:pt-8 lg:pb-20`}
      >
        <div className="lg:col-span-6">
          <h1
            id="hero-title"
            className="max-w-[9ch] text-[length:var(--text-hero)] leading-[0.88] text-story-field-fg"
          >
            {HERO.title}
          </h1>
          <p className="mt-6 max-w-[44ch] text-pretty text-[length:var(--text-lead)] leading-snug text-story-field-muted lg:mt-8">
            {HERO.lead}
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Button asChild size="lg" variant="onField">
              <Link href="/sign-up">{HERO.cta}</Link>
            </Button>
            <Link href="/feeds" className={FIELD_LINK}>
              {HERO.look}
            </Link>
          </div>
          {stats.students !== null && (
            <p className="mt-4 text-sm text-story-field-muted">
              <LocalNumber value={stats.students} /> verified students are already here.
            </p>
          )}
        </div>
        <div className="min-w-0 lg:col-span-6">
          <LandingPile />
          <p className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-story-field-muted">
            <Badge variant="example" className="border-story-field-muted bg-transparent text-story-field-fg">
              Example
            </Badge>
            {HERO.pileNote}
          </p>
        </div>
      </div>
    </section>
  );
}
