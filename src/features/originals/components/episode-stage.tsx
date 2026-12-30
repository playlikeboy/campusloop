"use client";

import { useClock } from "@/features/originals/hooks/use-clock";
import { useEpisodeAccess } from "@/features/originals/hooks/use-episode-access";
import { useNextEpisode } from "@/features/originals/hooks/use-next-episode";
import { type EpisodeView, showPath, type ShowView } from "@/lib/originals/view";
import Link from "next/link";
import { EpisodeGate } from "./episode-gate";
import { EpisodePlayer } from "./episode-player";
import { NextAction } from "./next-action";

export interface EpisodeStageProps {
  show: ShowView;
  episode: EpisodeView;
  renderedAt: number;
}

/** The player when this visitor may watch, else the cover. The server checks again before it sends the video. */
export function EpisodeStage({ show, episode, renderedAt }: EpisodeStageProps) {
  const now = useClock(renderedAt);
  const { access, checking } = useEpisodeAccess(show.slug, episode, now);
  const next = useNextEpisode(show, episode.number, now);
  if (access !== "open" && access !== "early") {
    return <EpisodeGate show={show.slug} episode={episode} access={access} checking={checking} now={now} />;
  }
  const end = next ? (
    <>
      <p className="sticker-caption text-3xl text-balance text-fg">
        Episode {next.episode.number}: {next.episode.title}
      </p>
      <p className="text-fg-muted">{next.line}</p>
      <NextAction show={show.slug} next={next} placement="player_end" />
    </>
  ) : (
    <>
      <p className="sticker-caption text-3xl text-balance text-fg">That was the last episode for now.</p>
      <Link href={showPath(show.slug)} className="py-3 font-semibold text-brand-text underline underline-offset-4">
        See all episodes
      </Link>
    </>
  );
  return <EpisodePlayer show={show.slug} showTitle={show.title} episode={episode} early={access === "early"} end={end} />;
}
