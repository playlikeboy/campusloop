import Link from "next/link";
import { ExampleSticker } from "@/components/marketing/example-sticker";
import { StoryHero } from "@/components/marketing/page-hero";
import { MarketingShell } from "@/components/shells/marketing-shell";
import { buttonVariants } from "@/components/ui/button";
import { NAV_GROUPS } from "@/constants/navigation";
import { getPublicStats } from "@/lib/public-stats";
import { breadcrumbJsonLd, buildMetadata, SITE_URL } from "@/lib/seo";
import { JsonLd } from "@/lib/seo/json-ld-script";

export const metadata = buildMetadata({
  title: "About",
  description:
    "CampusLoop is a free app for college students, started at BIT Mesra in India. A campus feed, notes, clubs, events and games in one place, with a badge for verified students.",
  path: "/about",
});

const FEATURE_GROUPS = NAV_GROUPS.filter((g) => g.id !== undefined && ["home", "events", "learn", "you"].includes(g.id));

export default async function AboutPage() {
  const stats = await getPublicStats();
  const directory =
    stats.directoryColleges > 0
      ? `${stats.directoryColleges.toLocaleString("en-IN")} colleges in ${stats.directoryCountries} countries are in our directory`
      : "Colleges in India and beyond are in our directory";

  return (
    <MarketingShell>
      <JsonLd
        data={[
          {
            "@type": "AboutPage",
            name: "About CampusLoop",
            url: `${SITE_URL}/about`,
            mainEntity: { "@id": `${SITE_URL}/#organization` },
          },
          breadcrumbJsonLd([{ name: "About", path: "/about" }]),
        ]}
      />

      <StoryHero
        title="Your whole campus. One app."
        lede="Posts, notes, clubs, events and all the everyday campus stuff, in one app. Anyone can join. Verified students get a badge, so you know who actually goes there."
        actions={
          <>
            <Link href="/sign-up" className={buttonVariants({ variant: "secondary", size: "lg" })}>
              Join free
            </Link>
            <Link
              href="/colleges"
              className="inline-flex min-h-11 items-center px-2 font-semibold text-story-field-fg underline underline-offset-4 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-story-field-fg"
            >
              Find your college
            </Link>
          </>
        }
        footnote="Started at BIT Mesra by Shaswat Raj."
        aside={
          <ExampleSticker author="2nd year, CSE" college="BIT Mesra">
            <p className="sticker-caption text-2xl">Anyone selling a cycle before winter break?</p>
          </ExampleSticker>
        }
      />

      <div className="mx-auto w-full max-w-[var(--container-marketing)] px-[var(--gutter)] py-16 sm:py-20">
        <section aria-labelledby="facts" className="grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <h2 id="facts" className="text-3xl text-fg md:text-4xl">
            The tl;dr
          </h2>
          <dl className="space-y-6 text-base">
            <div>
              <dt className="font-semibold text-fg">Who it's for</dt>
              <dd className="mt-1 text-fg-muted">
                College students, in India and anywhere else. Anyone can join with any email and pick their college as a
                member. Verify with a college email or the GitHub Student Developer Pack to get the verified
                badge. Some things, like Campus Match and anonymous posts, are for verified students.
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-fg">Where it's live</dt>
              <dd className="mt-1 text-fg-muted">
                Started at BIT Mesra, now open to students everywhere. {directory}, and new college pages open on request.
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-fg">Anonymous posts</dt>
              <dd className="mt-1 text-fg-muted">
                Anonymous posts never show your name or profile to anyone on CampusLoop. Your identity is
                encrypted separately and can only be recovered by CampusLoop for a lawful order or a serious
                safety report, and every such access is logged.
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-fg">Play</dt>
              <dd className="mt-1 text-fg-muted">
                Quick games with your campus: DP Battle (only if you opt in), Meme War, trivia, This or That
                and Branch Wars. Winning gets you badges and Loop Points.
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-fg">On your phone</dt>
              <dd className="mt-1 text-fg-muted">
                Use it in any browser, or try one of our free Android beta apps from the{" "}
                <Link href="/download" className="font-medium text-brand-text underline underline-offset-4 hover:no-underline">
                  download page
                </Link>
                . Turn on notifications to hear about replies and events.
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-fg">Why we built it</dt>
              <dd className="mt-1 text-fg-muted">
                College life was scattered across WhatsApp groups, random Telegram channels and ancient college
                portals. We wanted one place per campus, where you can tell who's actually a student.
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-fg">More from the team</dt>
              <dd className="mt-1 text-fg-muted">
                We also make other apps, like CampusLoop Atlas, DSALoop and CampusLoop Opportunities.{" "}
                <Link href="/products" className="font-medium text-brand-text underline underline-offset-4 hover:no-underline">
                  See all our apps
                </Link>
                .
              </dd>
            </div>
          </dl>
        </section>

        <section aria-labelledby="features" className="mt-20">
          <h2 id="features" className="text-3xl text-fg md:text-4xl">
            What's inside
          </h2>
          <div className="mt-8 divide-y divide-border rounded-lg border border-border bg-surface">
            {FEATURE_GROUPS.map((group) => (
              <div key={group.id} className="grid gap-x-8 gap-y-2 p-5 sm:p-6 md:grid-cols-[9rem_minmax(0,1fr)]">
                <h3 className="font-sans text-base font-semibold text-fg md:pt-2">{group.group}</h3>
                <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
                  {group.items.map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className="-mx-2 block rounded-md px-2 py-2 transition-ui hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="block font-semibold text-fg">{item.label}</span>
                        {item.desc && <span className="block text-sm text-fg-muted">{item.desc}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      </div>
    </MarketingShell>
  );
}
