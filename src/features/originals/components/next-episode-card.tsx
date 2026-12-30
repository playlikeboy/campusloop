"use client";

import { useClock } from "@/features/originals/hooks/use-clock";
import { useNextEpisode } from "@/features/originals/hooks/use-next-episode";
import type { EpisodeJoinPlacement } from "@/lib/browser/ga4-originals";
import type { ShowView } from "@/lib/originals/view";
import { CountdownSticker } from "@/ui/stickers";
import { NextAction } from "./next-action";
import { PosterArt } from "./poster-art";

export interface NextEpisodeCardProps {
  show: ShowView;
  /** The card is about the episode after this one. 0 for the first. */
  after: number;
  renderedAt: number;
  placement: EpisodeJoinPlacement;
  /** Show the time that is left while nobody can watch. */
  countdown?: boolean;
}

/** The next episode: its cover, when it comes out, and the way to see it a day early. */
export function NextEpisodeCard({ show, after, renderedAt, placement, countdown = false }: NextEpisodeCardProps) {
  const now = useClock(renderedAt);
  const next = useNextEpisode(show, after, now);
  if (!next) return null;
  const { episode, access, line } = next;
  const waiting = access === "wait" || access === "join";
  return (
    <section aria-label="Next episode" className="overflow-hidden rounded-lg border border-border bg-surface">
      <div className="flex gap-4 p-4">
        <div className="aspect-[9/16] w-24 shrink-0 overflow-hidden rounded-sm">
          <PosterArt src={episode.cover} alt={`Cover of episode ${episode.number}`} words={episode.hook || `Episode ${episode.number}`} small />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-sm font-semibold text-fg-muted">Next, episode {episode.number}</p>
          <h2 className="text-xl text-balance text-fg">{episode.title}</h2>
          <p className="text-sm text-fg-muted">{line}</p>
        </div>
      </div>
      <div className="flex flex-col gap-3 px-4 pb-4 empty:hidden">
        {countdown && waiting && <CountdownSticker variant="flat" title="Out for everybody in" target={episode.at} />}
        <NextAction show={show.slug} next={next} placement={placement} className="w-full sm:w-fit" />
      </div>
    </section>
  );
}
