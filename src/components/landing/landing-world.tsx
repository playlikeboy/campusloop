import Link from "next/link";
import { collegesHref } from "@/lib/colleges/directory-shared";
import { countryName } from "@/lib/country";
import type { PublicStats } from "@/lib/public-stats";
import { cn } from "@/lib/utils";
import { LANDING_CONTAINER } from "./landing-hero";

/** Below this the wall looks empty, and the counts are probably missing. */
const MIN_COUNTRIES = 6;

/** Type size follows the number of colleges listed: the bigger the word, the more campuses. */
const SIZE_TIERS: ReadonlyArray<readonly [min: number, className: string]> = [
  [10_000, "text-7xl sm:text-9xl"],
  [1_000, "text-5xl sm:text-7xl"],
  [300, "text-4xl sm:text-6xl"],
  [150, "text-3xl sm:text-5xl"],
  [0, "text-2xl sm:text-4xl"],
];

function sizeFor(colleges: number): string {
  return SIZE_TIERS.find(([min]) => colleges >= min)?.[1] ?? "";
}

const FIELD_LINK =
  "rounded-sm font-semibold text-story-field-fg underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-story-field-fg";

/** Where the colleges are: country names as one wall of type, each a link to its colleges. */
export function LandingWorld({ stats }: { stats: PublicStats }) {
  const { topCountries, directoryColleges, directoryCountries } = stats;
  if (topCountries.length < MIN_COUNTRIES) return null;

  return (
    <section id="world" className="story-field story-frame-ink overflow-x-clip" aria-labelledby="world-title">
      <div className={`${LANDING_CONTAINER} py-20 lg:py-28`}>
        <h2
          id="world-title"
          className="max-w-[16ch] text-balance text-[length:var(--text-display-s)] leading-none"
        >
          Your college is probably here already
        </h2>
        <p className="mt-5 max-w-[48ch] text-pretty text-lg text-story-field-muted">
          {directoryColleges.toLocaleString("en")} colleges in {directoryCountries} countries have a page
          waiting. The bigger the name, the more of them we list.
        </p>
        <ul className="mt-10 flex flex-wrap items-baseline gap-x-6 gap-y-3 sm:gap-x-9 sm:gap-y-4 lg:mt-14">
          {topCountries.map(({ code, colleges }) => (
            <li key={code} className="min-w-0">
              <Link
                href={collegesHref({ country: code })}
                className={cn(
                  "sticker-caption rounded-sm decoration-brand decoration-4 underline-offset-8 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-story-field-fg",
                  sizeFor(colleges)
                )}
              >
                {countryName(code)}
                <span className="sr-only">, {colleges.toLocaleString("en")} colleges</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-12 flex flex-wrap gap-x-6 gap-y-3 text-base">
          <Link href="/colleges" className={FIELD_LINK}>
            See every college
          </Link>
          <Link href="/college-request" className={FIELD_LINK}>
            Add one we missed
          </Link>
        </p>
      </div>
    </section>
  );
}
