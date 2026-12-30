import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EpisodeList } from "@/features/originals/components/episode-list";
import { PosterArt } from "@/features/originals/components/poster-art";
import { ShowStart } from "@/features/originals/components/show-start";
import { mainStep } from "@/features/originals/lib/main-step";
import { MarketingShell } from "@/features/shell/components/marketing-shell";
import { rhythmLabel } from "@/lib/originals/schedule";
import { showPath } from "@/lib/originals/view";
import { absoluteUrl, breadcrumbJsonLd, buildMetadata, ogImageUrl } from "@/lib/seo";
import { JsonLd } from "@/lib/seo/json-ld-script";
import { fitDescription } from "@/lib/seo/describe";
import { readShows } from "@/server/originals/catalog";

export const revalidate = 300;

/** Built on the first visit and then kept, so a new show needs no deploy. */
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ show: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { show: slug } = await params;
  const show = (await readShows()).find((entry) => entry.slug === slug);
  if (!show) notFound();
  return buildMetadata({
    title: `${show.title}: every episode, free to watch`,
    description: fitDescription(show.promise, [`${show.genre} in ${show.total} short episodes, free to watch.`]),
    path: showPath(show.slug),
    image: ogImageUrl(show.title, show.genre),
  });
}

export default async function ShowPage({ params }: Props) {
  const { show: slug } = await params;
  const renderedAt = Date.now();
  const show = (await readShows(renderedAt)).find((entry) => entry.slug === slug);
  if (!show) notFound();
  const path = showPath(show.slug);
  const rhythm = rhythmLabel(show.episodes);
  return (
    <MarketingShell className="dark">
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: "Originals", path: "/originals" },
            { name: show.title, path },
          ]),
          {
            "@type": "TVSeries",
            name: show.title,
            url: absoluteUrl(path),
            description: show.promise,
            genre: show.genre,
            isAccessibleForFree: true,
            containsSeason: { "@type": "TVSeason", seasonNumber: show.season, numberOfEpisodes: show.total },
          },
        ]}
      />
      <div className="mx-auto grid max-w-[var(--container)] gap-8 px-[var(--gutter)] py-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14 lg:py-14">
        <div className="lg:sticky lg:top-[calc(var(--app-bar-h)+2rem)] lg:self-start">
          <div className="aspect-[4/3] overflow-hidden rounded-lg border border-border sm:aspect-[16/9] lg:aspect-[4/5]">
            <PosterArt src={show.poster ?? mainStep(show, renderedAt).cover} alt={`Poster of ${show.title}`} words={show.title} eager />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-8">
          <header className="flex flex-col gap-3">
            <h1 className="text-(length:--text-display) leading-none text-fg">{show.title}</h1>
            <p className="text-lg text-pretty text-fg">{show.promise}</p>
            <p className="text-pretty text-fg-muted">{show.about}</p>
          </header>
          <ShowStart show={show} renderedAt={renderedAt} />
          <section aria-labelledby="season">
            <h2 id="season" className="text-2xl text-fg">
              Season {show.season}
            </h2>
            <p className="mt-1 mb-2 text-sm text-fg-muted">
              {show.total} episodes{rhythm ? `, ${rhythm.toLowerCase()}, India time` : ""}
            </p>
            <EpisodeList show={show} renderedAt={renderedAt} />
          </section>
          {show.slug === "seventy-five" && (
            <Link
              href="/tools/attendance"
              className="flex min-h-14 items-center justify-between gap-4 rounded-lg border border-border bg-surface px-4 py-3 transition-ui hover:bg-surface-muted"
            >
              <span>
                <span className="block font-semibold text-fg">And your own attendance?</span>
                <span className="block text-sm text-fg-muted">See how many classes you need, or can skip.</span>
              </span>
              <ArrowRight aria-hidden="true" className="size-5 shrink-0 text-fg-muted" />
            </Link>
          )}
        </div>
      </div>
    </MarketingShell>
  );
}
