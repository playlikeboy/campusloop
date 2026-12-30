"use client";

import { Play, RotateCcw } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { trackEpisodeComplete, trackEpisodeStart } from "@/lib/browser/ga4-originals";
import { type EpisodeView, videoPath } from "@/lib/originals/view";
import { Button } from "@/ui/button";
import { PosterArt } from "./poster-art";

export interface EpisodePlayerProps {
  show: string;
  showTitle: string;
  episode: EpisodeView;
  /** This member watches before the release. */
  early: boolean;
  /** Shown over the last picture: the next episode, or when it comes. */
  end: ReactNode;
}

type Phase = "ready" | "playing" | "ended" | "failed";

/** The vertical player. It starts with one tap and never by itself; the controls are those of the phone. */
export function EpisodePlayer({ show, showTitle, episode, early, end }: EpisodePlayerProps) {
  const video = useRef<HTMLVideoElement>(null);
  const counted = useRef({ start: false, end: false });
  const [phase, setPhase] = useState<Phase>("ready");
  const ref = { show, number: episode.number };

  const play = () => {
    setPhase("playing");
    // A refused play is not an error: the controls are there for a second tap.
    video.current?.play().catch(() => undefined);
  };
  const retry = () => {
    video.current?.load();
    play();
  };
  const onPlaying = () => {
    setPhase("playing");
    if (counted.current.start) return;
    counted.current.start = true;
    trackEpisodeStart(ref, early);
  };
  const onEnded = () => {
    setPhase("ended");
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    if (counted.current.end) return;
    counted.current.end = true;
    trackEpisodeComplete(ref, early);
  };

  return (
    <div className="relative size-full overflow-hidden bg-black">
      <video
        ref={video}
        src={videoPath(show, episode.number)}
        poster={episode.cover ?? undefined}
        preload="metadata"
        playsInline
        controls={phase === "playing"}
        aria-label={`${showTitle}, episode ${episode.number}: ${episode.title}`}
        onPlaying={onPlaying}
        onEnded={onEnded}
        onError={() => setPhase("failed")}
        className="size-full object-contain"
      />
      {phase === "ready" && (
        <button
          type="button"
          onClick={play}
          aria-label={`Play episode ${episode.number}`}
          className="group absolute inset-0 flex cursor-pointer items-center justify-center outline-none"
        >
          <span className="absolute inset-0">
            <PosterArt src={episode.cover} alt="" words={episode.hook} eager />
          </span>
          <span className="relative flex size-20 items-center justify-center rounded-full bg-brand text-brand-fg shadow-lg transition-ui group-hover:bg-brand-hover group-focus-visible:ring-4 group-focus-visible:ring-ring group-active:scale-[0.97]">
            <Play aria-hidden="true" className="size-9 translate-x-0.5 fill-current" />
          </span>
        </button>
      )}
      {phase === "ended" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-black/85 p-6 text-center">
          {end}
          <Button variant="ghost" onClick={play}>
            <RotateCcw aria-hidden="true" />
            Watch again
          </Button>
        </div>
      )}
      {phase === "failed" && (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/85 p-6 text-center">
          <p className="text-fg">The video did not load. Check your connection.</p>
          <Button onClick={retry}>Try again</Button>
          {episode.instagram && (
            <a href={episode.instagram} target="_blank" rel="noopener noreferrer" className="py-3 text-sm text-fg-muted underline underline-offset-4">
              Watch it on Instagram
            </a>
          )}
        </div>
      )}
    </div>
  );
}
