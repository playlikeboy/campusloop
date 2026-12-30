"use client";

import { useSyncExternalStore } from "react";
import { useViewerLocale } from "@/ui/hooks/use-viewer-locale";
import { CLOCK_PLACES, doingAt, placeTime } from "@/features/landing/lib/landing-places";

const MINUTE_MS = 60_000;
const CLOCK_POLL_MS = 5000;

function subscribeToClock(onChange: () => void): () => void {
  const timer = window.setInterval(onChange, CLOCK_POLL_MS);
  return () => window.clearInterval(timer);
}

const currentMinute = () => Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS;

/** What time it is on five campuses right now, and what people there are probably doing. */
export function LandingClocks() {
  // No time in the server HTML: visitors get a saved snapshot, so its clocks would be wrong.
  const minute = useSyncExternalStore(subscribeToClock, currentMinute, () => null);
  const { locale } = useViewerLocale();
  const now = minute === null ? null : new Date(minute);
  return (
    <ul className="divide-y divide-border border-y border-border">
      {CLOCK_PLACES.map(({ city, timeZone }) => (
        <li key={city} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 py-3 sm:grid-cols-[9rem_minmax(0,1fr)_auto]">
          <span className="sticker-caption text-2xl">{city}</span>
          <span className="order-last col-span-2 min-h-6 text-fg-muted sm:order-none sm:col-span-1">
            {now && doingAt(timeZone, now)}
          </span>
          <span className="sticker-caption text-2xl whitespace-nowrap tabular-nums">
            {now ? placeTime(timeZone, now, locale) : <span aria-hidden="true">--:--</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
