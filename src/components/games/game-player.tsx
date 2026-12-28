"use client";

import { Maximize, Minimize, Play } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Props = {
  title: string;
  embedUrl: string;
  poster: string;
  posterWidth: number;
  posterHeight: number;
  /** Native size of the game; sets the shape of the frame. */
  width: number;
  height: number;
};

/**
 * Poster first, game on tap. The iframe is not in the page until the player
 * asks for it, so the page stays light and no third-party code runs on load.
 *
 * The frame is sandboxed without `allow-top-navigation`: a game can run
 * scripts and open a new tab, but it cannot move this tab away from CampusLoop.
 */
export function GamePlayer({ title, embedUrl, poster, posterWidth, posterHeight, width, height }: Props) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  /** Real browser fullscreen. */
  const [fullscreen, setFullscreen] = useState(false);
  /** Fills the window with CSS where the Fullscreen API is missing (iPhone Safari). */
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === frameRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [expanded]);

  const toggleFullscreen = useCallback(async () => {
    const el = frameRef.current;
    if (!el) return;
    if (expanded) return setExpanded(false);
    if (document.fullscreenElement) return void document.exitFullscreen();
    if (typeof el.requestFullscreen === "function") {
      try {
        await el.requestFullscreen();
        return;
      } catch {
        // Blocked or unsupported: fall through to the CSS version.
      }
    }
    setExpanded(true);
  }, [expanded]);

  const big = fullscreen || expanded;
  const portrait = height > width;
  // The poster keeps its own shape so its title art is never cropped; the game frame uses the game's shape.
  const aspectRatio = playing ? `${width} / ${height}` : `${posterWidth} / ${posterHeight}`;

  return (
    <div
      className="space-y-3"
      // On wide screens the poster and its button stay short enough that the button is above the fold.
      style={playing ? undefined : { maxWidth: `calc(60svh * ${posterWidth} / ${posterHeight})` }}
    >
      <div
        ref={frameRef}
        className={cn(
          "relative overflow-hidden bg-surface-sunken",
          expanded
            ? "fixed inset-0 z-(--z-modal)"
            : cn("w-full rounded-lg border border-border", playing && portrait ? "mx-auto max-w-md" : "", "max-h-[80svh]")
        )}
        style={big ? undefined : { aspectRatio }}
      >
        {playing ? (
          <iframe
            src={embedUrl}
            title={`${title} game`}
            className="absolute inset-0 size-full border-0"
            allow="autoplay; fullscreen; gamepad"
            allowFullScreen
            referrerPolicy="no-referrer-when-downgrade"
            loading="lazy"
            sandbox="allow-scripts allow-same-origin allow-popups allow-pointer-lock allow-orientation-lock allow-forms"
          />
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={poster}
              alt={`${title} screenshot`}
              width={posterWidth}
              height={posterHeight}
              fetchPriority="high"
              decoding="async"
              className="absolute inset-0 size-full object-cover object-top"
            />
          </>
        )}
        {expanded && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setExpanded(false)}
            className="absolute top-[max(0.5rem,env(safe-area-inset-top))] right-2 z-10"
          >
            <Minimize aria-hidden="true" />
            Close
          </Button>
        )}
      </div>

      <div className={cn("flex flex-wrap items-center gap-2", !playing && "flex-col")}>
        {playing ? (
          <Button variant="secondary" onClick={toggleFullscreen}>
            {big ? <Minimize aria-hidden="true" /> : <Maximize aria-hidden="true" />}
            {big ? "Exit full screen" : "Full screen"}
          </Button>
        ) : (
          <Button size="lg" className="w-full" onClick={() => setPlaying(true)} data-game-play>
            <Play aria-hidden="true" />
            <span className="truncate">Play {title}</span>
          </Button>
        )}
        {playing && (
          <Button variant="ghost" onClick={() => setPlaying(false)}>
            Stop game
          </Button>
        )}
      </div>
    </div>
  );
}
