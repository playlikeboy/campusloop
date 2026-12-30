import Link from "next/link";
import { collegesHref } from "@/lib/colleges/directory-shared";
import { countryName } from "@/lib/country";
import type { PublicStats } from "@/server/platform/public-stats";
import { cn } from "@/lib/utils";
import { LandingClocks } from "./landing-clocks";
import { LandingCollegeSearch } from "./landing-college-search";
import { collegeCountHint, LANDING_CONTAINER, PAGE_LINK } from "@/features/landing/lib/landing-shared";

/** Below this the wall looks empty, and the counts are probably missing. */
const MIN_COUNTRIES = 6;

/** Type size follows the number of colleges listed: the bigger the word, the more campuses. */
const SIZE_TIERS: ReadonlyArray<readonly [min: number, className: string]> = [
  [10_000, "text-6xl sm:text-8xl"],
  [1_000, "text-4xl sm:text-6xl"],
  [300, "text-3xl sm:text-5xl"],
  [150, "text-2xl sm:text-4xl"],
  [0, "text-xl sm:text-3xl"],
];

function sizeFor(colleges: number): string {
  return SIZE_TIERS.find(([min]) => colleges >= min)?.[1] ?? "";
}

function CountryWall({ countries }: { countries: PublicStats["topCountries"] }) {
  if (countries.length < MIN_COUNTRIES) return null;
  return (
    <>
      <p className="mt-16 text-lg text-fg-muted lg:mt-24">The bigger the name, the more colleges we list there.</p>
      <ul className="mt-6 flex flex-wrap items-baseline gap-x-6 gap-y-3 sm:gap-x-9 sm:gap-y-4">
        {countries.map(({ code, colleges }) => (
          <li key={code} className="min-w-0">
            <Link
              href={collegesHref({ country: code })}
              className={cn(
                "sticker-caption rounded-sm decoration-brand decoration-4 underline-offset-8 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring",
                sizeFor(colleges)
              )}
            >
              {countryName(code)}
              <span className="sr-only">, {colleges.toLocaleString("en")} colleges</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The day never ends: five campus clocks, then find your own college. */
export function LandingWorld({ stats }: { stats: PublicStats }) {
  return (
    <section id="world" className="overflow-x-clip" aria-labelledby="world-title">
      <div className={`${LANDING_CONTAINER} py-20 lg:py-28`}>
        <div className="grid gap-12 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-6">
            <h2
              id="world-title"
              className="max-w-[12ch] text-balance text-[length:var(--text-display-s)] leading-none text-fg"
            >
              It's always lunch somewhere
            </h2>
            <p className="mt-5 max-w-[42ch] text-pretty text-[length:var(--text-lead)] leading-snug text-fg-muted">
              Read what other campuses are up to, or stay with your own. Your college probably has a page already.
            </p>
            <div className="mt-8 max-w-xl">
              <LandingCollegeSearch label="Find your college" hint={collegeCountHint(stats)} />
              <p className="mt-4 text-fg-muted">
                Not there?{" "}
                <Link href="/college-request" className={PAGE_LINK}>
                  Ask us to add it
                </Link>
              </p>
            </div>
          </div>
          <div className="lg:col-span-5 lg:col-start-8">
            <LandingClocks />
          </div>
        </div>
        <CountryWall countries={stats.topCountries} />
      </div>
    </section>
  );
}
