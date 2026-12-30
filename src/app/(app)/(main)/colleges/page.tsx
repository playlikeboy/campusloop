import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CollegesSkeleton } from "@/ui/skeleton-card";
import {
  COLLEGE_DIRECTORY_STATES,
  type CollegeDirectoryPage,
  collegesHref,
  type DirectoryState,
  directoryPlace,
  getCollegeDirectoryPage,
  listStatePages,
  STATE_PAGE_MIN_COLLEGES,
} from "@/server/colleges/directory";
import { countryName, inPlace, isForeignCountry, normalizeCountryCode } from "@/lib/country";
import { getPublicStats } from "@/server/platform/public-stats";
import { absoluteUrl, breadcrumbJsonLd, buildMetadata } from "@/lib/seo";
import { fitDescription } from "@/lib/seo/describe";
import { JsonLd } from "@/lib/seo/json-ld-script";
import CollegesClient from "@/features/colleges/components/colleges-client";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseDirectoryParams(sp: Record<string, string | string[] | undefined>) {
  const page = Math.max(1, parseInt(first(sp.page) || "1", 10) || 1);
  const state = first(sp.state) || "ALL";
  const country = normalizeCountryCode(first(sp.country));
  const q = (first(sp.q) || "").trim();
  const category = first(sp.category) || "ALL";
  const tab = first(sp.tab) || "directory";
  return { page, state, country, q, category, tab };
}

const DESCRIPTION =
  "Find your college on CampusLoop. Search colleges worldwide by name, city or country, then see student posts, events, notes and past papers from each campus.";

/** The state pages of the country being browsed. India's states have their own list. */
async function statesAbroad(country: string | null): Promise<DirectoryState[]> {
  if (!isForeignCountry(country)) return [];
  try {
    return (await listStatePages()).filter((page) => page.country === country);
  } catch (error) {
    console.error("Failed to list state pages:", error);
    return [];
  }
}

const NAV_LINK = "underline-offset-4 transition-ui hover:text-fg hover:underline";

function directoryTitle(page: number, place: string | null) {
  const title = place ? `Colleges in ${place}` : "Colleges";
  return page > 1 ? `${title} · Page ${page}` : title;
}

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const { page, state, country, q } = parseDirectoryParams(await searchParams);
  const place = directoryPlace(state, country);
  // A page number or state that matches no college (?page=999, ?state=Atlantis) is not indexed.
  const listing = q ? null : await getCollegeDirectoryPage({ page, state, country }).catch(() => null);
  const isEmpty = !q && listing !== null && listing.colleges.length === 0;
  // A state abroad with a handful of colleges works for people, but is too thin for search engines.
  const isThin = state !== "ALL" && isForeignCountry(country) && listing !== null && listing.total < STATE_PAGE_MIN_COLLEGES;
  // Paginated, state-filtered and country-filtered listings are their own canonical; search results are not indexed.
  return buildMetadata({
    title: directoryTitle(page, place),
    description:
      place
        ? fitDescription(`Colleges in ${place} on CampusLoop. Open a college to see student posts, events, notes and past papers`, [
            `Search by name or city, then join your campus for free`,
          ])
        : DESCRIPTION,
    path: collegesHref({ page, state, country }),
    keepQuery: true,
    image: { url: "/og-colleges.png", width: 1200, height: 630, alt: "Colleges on CampusLoop" },
    noindex: Boolean(q) || isEmpty || isThin,
  });
}

export default async function CollegesPage({ searchParams }: { searchParams: SearchParams }) {
  const { page, state, country, q, category, tab } = parseDirectoryParams(await searchParams);

  // Search, category chips and the leaderboard are interactive-only views; the
  // crawlable directory is page + state + country, which is what gets server-rendered.
  const prerender = !q && category === "ALL" && tab !== "leaderboard";
  const [initial, stats, states] = await Promise.all([
    prerender
      ? getCollegeDirectoryPage({ page, state, country }).catch((error): CollegeDirectoryPage | null => {
          console.error("Failed to prerender college directory:", error);
          return null;
        })
      : null,
    getPublicStats(),
    statesAbroad(country),
  ]);

  const listPath = collegesHref({ page, state, country });
  const collection = {
    "@type": "CollectionPage",
    "@id": `${absoluteUrl(listPath)}#page`,
    name: directoryTitle(page, directoryPlace(state, country)),
    url: absoluteUrl(listPath),
    description: DESCRIPTION,
    ...(initial
      ? {
          mainEntity: {
            "@type": "ItemList",
            numberOfItems: initial.colleges.length,
            itemListElement: initial.colleges.map((college, index) => ({
              "@type": "ListItem",
              position: (initial.page - 1) * 50 + index + 1,
              name: college.name,
              url: absoluteUrl(`/college/${college.slug || college.id}`),
            })),
          },
        }
      : {}),
  };

  return (
    <>
      <JsonLd data={[collection, breadcrumbJsonLd([{ name: "Colleges", path: "/colleges" }])]} />
      <Suspense fallback={<CollegesSkeleton />}>
        {/* The key restarts the list when a state or country link changes the URL. */}
        <CollegesClient
          key={`${state}|${country}|${page}`}
          initialColleges={initial?.colleges}
          initialTotal={initial?.total}
          initialTotalPages={initial?.totalPages}
          countryStates={states.map((page) => page.state)}
        />
      </Suspense>
      {/* Crawlable state filters: the dropdown above is a <select>, which search engines cannot follow. */}
      {country && states.length > 0 && (
        <nav
          aria-label={`Browse colleges in ${countryName(country)} by state`}
          className="mx-auto w-full max-w-3xl pb-10 text-sm text-fg-muted sm:px-1"
        >
          <h2 className="mb-2 text-xl font-bold text-fg">Colleges in {inPlace(countryName(country))} by state</h2>
          <ul className="flex flex-wrap gap-x-4 gap-y-2">
            <li>
              <Link href={collegesHref({ country })} className={NAV_LINK}>
                All of {inPlace(countryName(country))}
              </Link>
            </li>
            {states.map((page) => (
              <li key={page.state}>
                <Link href={collegesHref({ state: page.state, country })} className={NAV_LINK}>
                  {page.state} <span className="tabular-nums text-fg-subtle">{page.colleges}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {/* These are Indian states, so they do not belong on another country's page. */}
      {!isForeignCountry(country) && (
        <nav
          aria-label="Browse colleges by state"
          className="mx-auto w-full max-w-3xl pb-10 text-sm text-fg-muted sm:px-1"
        >
          <h2 className="mb-2 text-xl font-bold text-fg">Colleges by state</h2>
          <ul className="flex flex-wrap gap-x-4 gap-y-2">
            <li>
              <Link href="/colleges" className={NAV_LINK}>
                All states
              </Link>
            </li>
            {COLLEGE_DIRECTORY_STATES.map((s) => (
              <li key={s}>
                <Link href={collegesHref({ state: s })} className={NAV_LINK}>
                  {s}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {stats.topCountries.length > 0 && (
        <nav
          aria-label="Browse colleges by country"
          className="mx-auto w-full max-w-3xl pb-28 text-sm text-fg-muted sm:px-1"
        >
          <h2 className="mb-2 text-xl font-bold text-fg">Colleges by country</h2>
          <ul className="flex flex-wrap gap-x-4 gap-y-2">
            {stats.topCountries.map(({ code }) => (
              <li key={code}>
                <Link
                  href={collegesHref({ country: code })}
                  className={NAV_LINK}
                >
                  {countryName(code)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </>
  );
}
