"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useClock } from "@/features/originals/hooks/use-clock";
import { episodeStates, type EpisodeState, whenLabel } from "@/lib/originals/schedule";
import { episodePath, type EpisodeView, type ShowView } from "@/lib/originals/view";
import { cn } from "@/lib/utils";
import { PosterArt } from "./poster-art";

function stateLine(episode: EpisodeView, state: EpisodeState, now: number): string {
  if (state === "out") return episode.seconds ? `Out now, ${episode.seconds} seconds` : "Out now";
  if (state === "late") return "Running late";
  const when = whenLabel(episode.at, now);
  return when.charAt(0).toUpperCase() + when.slice(1);
}

export interface EpisodeListProps {
  show: ShowView;
  renderedAt: number;
  /** The episode this page is about. */
  current?: number;
}

/** Every episode of the season in order. Only those with something to see are links. */
export function EpisodeList({ show, renderedAt, current }: EpisodeListProps) {
  const now = useClock(renderedAt);
  const states = episodeStates(show.episodes, now);
  return (
    <ol className="divide-y divide-border">
      {show.episodes.map((episode, i) => {
        const state = states[i];
        const isLink = state !== "coming" && episode.number !== current;
        const row = (
          <>
            <span className="flex h-20 w-[45px] shrink-0 items-center justify-center overflow-hidden rounded-sm bg-surface-muted">
              {state !== "coming" && episode.cover ? (
                <PosterArt src={episode.cover} alt="" words={String(episode.number)} small />
              ) : (
                <span className="sticker-caption text-xl text-fg-muted">{episode.number}</span>
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className={cn("block font-semibold text-balance", state === "coming" ? "text-fg-muted" : "text-fg")}>
                {episode.number}. {episode.title}
              </span>
              <span className={cn("mt-0.5 block text-sm", state === "out" ? "text-brand-text" : "text-fg-muted")}>
                {episode.number === current ? "This episode" : stateLine(episode, state, now)}
              </span>
            </span>
            {isLink && <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-fg-muted" />}
          </>
        );
        const className = "flex min-h-14 items-center gap-4 py-3";
        return (
          <li key={episode.number} aria-current={episode.number === current ? "true" : undefined}>
            {isLink ? (
              <Link
                href={episodePath(show.slug, episode.number)}
                className={cn(className, "-mx-2 rounded-md px-2 transition-ui hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none")}
              >
                {row}
              </Link>
            ) : (
              <div className={className}>{row}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
