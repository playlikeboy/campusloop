"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Badge } from "@/components/ui/badge";
import { StoryProgress } from "@/components/ui/stickers";
import { useViewerLocale } from "@/hooks/use-viewer-locale";
import { cn } from "@/lib/utils";
import { homePlaceIndex, placeTime, STORY_PLACES } from "./landing-places";
import { STORY_MOMENTS, StoryMomentSticker } from "./landing-story-moments";

const SEGMENT_MS = 7000;
const MINUTE_MS = 60_000;
const CLOCK_POLL_MS = 5000;

const FIELD_CLASS = {
  ink: "story-frame-ink",
  deep: "story-frame-deep",
  paper: "story-frame-paper",
} as const;

const FOCUS_RING = "outline-none focus-visible:ring-2 focus-visible:ring-story-field-fg";

function subscribeToClock(onChange: () => void): () => void {
  const timer = window.setInterval(onChange, CLOCK_POLL_MS);
  return () => window.clearInterval(timer);
}

const currentMinute = () => Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS;

function usePageHidden(): boolean {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const onVisibility = () => setHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);
  return hidden;
}

/** The story's time sticker: what time it is in that city right now. */
function PlaceClock({ city, timeZone }: { city: string; timeZone: string }) {
  // No time in the server HTML: it is a saved snapshot, so its clock would be wrong.
  const minute = useSyncExternalStore(subscribeToClock, currentMinute, () => null);
  const { locale } = useViewerLocale();
  return (
    <p className="px-4 pb-5 sm:px-5">
      <span className="sticker-caption block text-4xl tabular-nums sm:text-5xl">
        {minute === null ? <span aria-hidden="true">--:--</span> : placeTime(timeZone, new Date(minute), locale)}
      </span>
      <span className="mt-1 block text-sm text-story-field-muted">in {city} right now</span>
    </p>
  );
}

function PlacePicker({ index, onPick }: { index: number; onPick: (index: number) => void }) {
  return (
    <ul aria-label="Pick a campus" className="mt-4 flex flex-wrap items-center justify-center gap-y-2 sm:gap-x-1">
      {STORY_PLACES.map(({ id, city }, i) => (
        <li key={id}>
          <button
            type="button"
            aria-current={i === index ? "true" : undefined}
            onClick={() => onPick(i)}
            className={cn(
              "min-h-11 cursor-pointer rounded-full px-2 text-sm sm:px-3 font-semibold transition-ui",
              FOCUS_RING,
              i === index ? "bg-story-field-fg text-story-field-action" : "text-story-field-fg hover:bg-story-field-fg/15"
            )}
          >
            {city}
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * Phone-height story that visits five campuses. Each moment sets its own field
 * and carries a sticker you can use. It opens on the visitor's side of the
 * world, moves on by itself, and pauses while you interact with it.
 */
export function LandingStoryFrame() {
  const { timeZone } = useViewerLocale();
  const [picked, setPicked] = useState<number | null>(null);
  const [userPaused, setUserPaused] = useState(false);
  const [engaged, setEngaged] = useState(false);
  const hidden = usePageHidden();

  const count = STORY_MOMENTS.length;
  const index = picked ?? homePlaceIndex(timeZone);
  const moment = STORY_MOMENTS[index];
  const place = STORY_PLACES[index];
  const paused = userPaused || engaged || hidden;
  const PauseIcon = userPaused ? Play : Pause;

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Example campus stories"
      onPointerEnter={() => setEngaged(true)}
      onPointerLeave={() => setEngaged(false)}
      onFocus={() => setEngaged(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setEngaged(false);
      }}
      className="mx-auto w-full max-w-[400px]"
    >
      <div
        className={cn(
          "story-field flex aspect-[9/15] flex-col overflow-hidden rounded-xl shadow-sticker-lift transition-colors duration-300 sm:aspect-[9/14]",
          FIELD_CLASS[moment.field]
        )}
      >
        <div className="px-3 pt-3">
          <StoryProgress
            count={count}
            current={index}
            duration={SEGMENT_MS}
            paused={paused}
            tone="onField"
            onComplete={() => setPicked((index + 1) % count)}
          />
        </div>
        <header className="flex items-center gap-3 px-4 pt-3">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand font-display text-sm font-bold text-brand-fg"
          >
            {moment.who.charAt(0)}
          </span>
          <span className="min-w-0 flex-1 text-sm">
            <strong className="block truncate font-semibold">{moment.who}</strong>
            <span className="text-story-field-muted">{moment.when} ago</span>
          </span>
          <Badge variant="example" className="border-story-field-muted bg-transparent text-story-field-fg">
            Example
          </Badge>
          <button
            type="button"
            onClick={() => setUserPaused((p) => !p)}
            aria-label={userPaused ? "Play stories" : "Pause stories"}
            className={cn(
              "-mr-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full",
              FOCUS_RING
            )}
          >
            <PauseIcon className="size-5" aria-hidden="true" />
          </button>
        </header>
        <div
          key={moment.place}
          aria-live={paused ? "polite" : "off"}
          aria-roledescription="slide"
          aria-label={`${index + 1} of ${count}, ${place.city}: ${moment.caption}`}
          className="flex min-h-0 flex-1 flex-col justify-start gap-5 overflow-y-auto px-4 pt-4 pb-5 sm:px-5"
        >
          <p className="sticker-caption text-balance text-4xl text-story-field-fg sm:text-6xl">
            {moment.caption}
          </p>
          <div className={cn("sticker-pop", index % 2 ? "[--pop-from:5deg]" : "[--pop-from:-6deg]")}>
            <StoryMomentSticker moment={moment} />
          </div>
        </div>
        <PlaceClock city={place.city} timeZone={place.timeZone} />
      </div>
      <PlacePicker index={index} onPick={setPicked} />
    </section>
  );
}
