import Link from "next/link";
import { LocalNumber } from "@/components/common/local-date";
import { Button } from "@/components/ui/button";
import type { PublicStats } from "@/lib/public-stats";
import { LandingCollegeSearch } from "./landing-college-search";
import { HERO, TAPE_WORDS } from "./landing-copy";
import { LandingStoryFrame } from "./landing-story-frame";

export const LANDING_CONTAINER = "mx-auto w-full max-w-[var(--container-marketing)] px-[var(--gutter)]";

const HERO_LINK =
  "rounded-sm text-base font-semibold text-story-field-fg underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-story-field-fg";

export function collegeCountHint(stats: PublicStats): string | undefined {
  return stats.directoryColleges > 0
    ? stats.directoryCountries > 1
      ? `${stats.directoryColleges.toLocaleString("en")} colleges in ${stats.directoryCountries} countries`
      : `${stats.directoryColleges.toLocaleString("en")} colleges listed so far`
    : undefined;
}

/** First viewport: the headline across the page, courses, join and college search side by side, then campuses fanned out below. */
export function LandingHero({ stats }: { stats: PublicStats }) {
  return (
    <section className="story-field overflow-x-clip" aria-labelledby="hero-title">
      <div className={`${LANDING_CONTAINER} pt-10 pb-20 sm:pt-14 sm:pb-24 lg:pt-12`}>
        <h1
          id="hero-title"
          className="flex flex-wrap items-center gap-x-[0.28em] gap-y-3 text-[length:var(--text-display)] leading-[0.95] text-story-field-fg"
        >
          <span>{HERO.titleLead}</span>{" "}
          <span className="-rotate-2 rounded-sticker bg-sticker px-[0.22em] pt-[0.06em] pb-[0.14em] text-brand-text shadow-sticker-lift">
            {HERO.titleSticker}
          </span>
        </h1>
        <div className="mt-8 grid gap-8 lg:mt-10 lg:grid-cols-2 lg:items-start lg:gap-16">
          <div className="min-w-0">
            <p className="max-w-[46ch] text-pretty text-[length:var(--text-lead)] leading-snug text-story-field-muted">
              {HERO.lead}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
              <Button asChild size="lg" variant="onField">
                <Link href="/courses">{HERO.cta}</Link>
              </Button>
              <Link href="/sign-up" className={HERO_LINK}>
                {HERO.join}
              </Link>
              <Link href="/sign-in" className={HERO_LINK}>
                Already in? Log in
              </Link>
            </div>
            {stats.students !== null && (
              <p className="mt-4 text-sm text-story-field-muted">
                <LocalNumber value={stats.students} /> verified students are already here.
              </p>
            )}
          </div>
          <LandingCollegeSearch label="Is your college here?" hint={collegeCountHint(stats)} tone="field" />
        </div>
      </div>
      <div className="-mt-8 pb-20 sm:-mt-10 sm:pb-24 lg:pb-28">
        <LandingStoryFrame />
      </div>
    </section>
  );
}

function TapeRun({ hidden }: { hidden?: boolean }) {
  return (
    <ul aria-hidden={hidden} className="flex shrink-0 items-center">
      {TAPE_WORDS.map(({ label, href }) => (
        <li key={label} className="flex items-center">
          <Link
            href={href}
            tabIndex={hidden ? -1 : undefined}
            className="sticker-caption px-5 text-3xl whitespace-nowrap underline-offset-8 hover:underline sm:px-7 sm:text-5xl"
          >
            {label}
          </Link>
          <span aria-hidden="true" className="size-3 shrink-0 rotate-12 rounded-sm bg-brand sm:size-4" />
        </li>
      ))}
    </ul>
  );
}

/** Ink tape stuck across the seam between the hero and the page: what lives here, in the caption voice. */
export function LandingTape() {
  return (
    <div className="relative z-10 -my-7 overflow-x-clip sm:-my-9">
      <div className="story-field story-frame-ink -mx-[3%] -rotate-1 py-4 shadow-sticker-lift sm:py-5">
        <div className="landing-tape flex w-max">
          <TapeRun />
          <TapeRun hidden />
        </div>
      </div>
    </div>
  );
}
