import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EpisodeList } from "@/features/originals/components/episode-list";
import { EpisodeStage } from "@/features/originals/components/episode-stage";
import { NextEpisodeCard } from "@/features/originals/components/next-episode-card";
import { ShareEpisode } from "@/features/originals/components/share-episode";
import { MarketingShell } from "@/features/shell/components/marketing-shell";
import { dayLabel, decideAccess } from "@/lib/originals/schedule";
import { episodePath, type EpisodeView, showPath, type ShowView, videoPath } from "@/lib/originals/view";
import { absoluteUrl, breadcrumbJsonLd, buildMetadata, ogImageUrl } from "@/lib/seo";
import { fitDescription, fitTitle } from "@/lib/seo/describe";
import { JsonLd } from "@/lib/seo/json-ld-script";
import { buttonVariants } from "@/ui/button";
import { readShows } from "@/server/originals/catalog";

export const revalidate = 300;

/** Built on the first visit and then kept, so a new episode needs no deploy. */
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ show: string; episode: string }> };

async function load({ params }: Props, now: number): Promise<{ show: ShowView; episode: EpisodeView; isOut: boolean }> {
  const { show: slug, episode: number } = await params;
  const show = (await readShows(now)).find((entry) => entry.slug === slug);
  const episode = show?.episodes.find((entry) => String(entry.number) === number);
  if (!show || !episode) notFound();
  return { show, episode, isOut: decideAccess({ ...episode, isMember: false, now }) === "open" };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { show, episode, isOut } = await load(props, Date.now());
  const title = fitTitle(`${show.title} episode ${episode.number}: ${episode.title}`);
  return buildMetadata({
    title,
    description: fitDescription(episode.text || show.promise, [`Episode ${episode.number} of ${show.title}, free to watch.`, `${show.genre} by CampusLoop.`]),
    path: episodePath(show.slug, episode.number),
    image: ogImageUrl(episode.title, `${show.title}, episode ${episode.number}`),
    // An episode that is not out has nothing to find yet.
    robots: isOut ? undefined : { index: false, follow: true },
  });
}

/** Only for episodes that are out: search engines get the video itself, not a promise. */
function videoJsonLd(show: ShowView, episode: EpisodeView): Record<string, unknown> {
  return {
    "@type": "VideoObject",
    name: `${show.title} episode ${episode.number}: ${episode.title}`,
    description: episode.text,
    thumbnailUrl: episode.cover ? absoluteUrl(episode.cover) : ogImageUrl(episode.title, show.title),
    uploadDate: episode.at,
    contentUrl: absoluteUrl(videoPath(show.slug, episode.number)),
    isAccessibleForFree: true,
    isPartOf: { "@type": "TVSeries", name: show.title, url: absoluteUrl(showPath(show.slug)) },
    ...(episode.seconds ? { duration: `PT${episode.seconds}S` } : {}),
  };
}

export default async function EpisodePage(props: Props) {
  const renderedAt = Date.now();
  const { show, episode, isOut } = await load(props, renderedAt);
  const path = episodePath(show.slug, episode.number);
  const previous = show.episodes.find((entry) => entry.number === episode.number - 1);
  const trail = breadcrumbJsonLd([
    { name: "Originals", path: "/originals" },
    { name: show.title, path: showPath(show.slug) },
    { name: episode.title, path },
  ]);
  return (
    <MarketingShell className="dark">
      <JsonLd data={isOut ? [trail, videoJsonLd(show, episode)] : [trail]} />
      <div className="mx-auto max-w-[var(--container)] lg:grid lg:grid-cols-[auto_minmax(0,1fr)] lg:gap-12 lg:px-[var(--gutter)] lg:py-8">
        <div className="bg-black lg:sticky lg:top-[calc(var(--app-bar-h)+2rem)] lg:self-start lg:bg-transparent">
          <div className="mx-auto aspect-[9/16] h-[calc(100svh-var(--app-bar-h)-5rem)] max-h-[52rem] min-h-[26rem] max-w-full overflow-hidden lg:h-[calc(100svh-var(--app-bar-h)-4rem)] lg:rounded-lg">
            <EpisodeStage show={show} episode={episode} renderedAt={renderedAt} />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-8 px-[var(--gutter)] py-5 lg:px-0 lg:py-2">
          <header className="flex flex-col gap-3">
            <Link href={showPath(show.slug)} className="w-fit py-1 text-sm font-semibold text-brand-text underline-offset-4 hover:underline">
              {show.title}, season {show.season}, episode {episode.number}
            </Link>
            <h1 className="text-(length:--text-section) leading-none text-balance text-fg">{episode.title}</h1>
            {episode.text && <p className="text-lg text-pretty text-fg">{episode.text}</p>}
            <p className="text-sm text-fg-muted">
              {isOut ? "Out since" : "Comes out on"} {dayLabel(episode.at)}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <ShareEpisode path={path} title={`${show.title}: ${episode.title}`} item={`${show.slug}-${episode.number}`} />
              {previous && (
                <Link href={episodePath(show.slug, previous.number)} className={buttonVariants({ variant: "ghost" })}>
                  <ArrowLeft aria-hidden="true" />
                  Episode {previous.number}
                </Link>
              )}
            </div>
          </header>
          {isOut && <NextEpisodeCard show={show} after={episode.number} renderedAt={renderedAt} placement="next_episode" />}
          <section aria-labelledby="episodes">
            <h2 id="episodes" className="mb-2 text-2xl text-fg">
              All episodes
            </h2>
            <EpisodeList show={show} renderedAt={renderedAt} current={episode.number} />
          </section>
        </div>
      </div>
    </MarketingShell>
  );
}
