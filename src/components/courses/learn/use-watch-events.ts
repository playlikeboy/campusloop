"use client";

import { useCallback } from "react";
import { trackLectureStart, trackLectureWatch5Min } from "@/lib/analytics/ga4";
import { EMPTY_WATCH, watchTick } from "@/lib/courses/watch-events";

/** Module scope: moving to the next lecture remounts the player, but it is still one visit. */
let visit = EMPTY_WATCH;

/** Sends the "lecture started" and "watched five minutes" events from the player's ticks. */
export function useWatchEvents(slug: string, lectureId: string, signedIn: boolean) {
  return useCallback(
    (sec: number) => {
      const { state, events } = watchTick(visit, lectureId, sec);
      visit = state;
      for (const event of events) {
        if (event === "start") trackLectureStart(slug, lectureId, signedIn);
        else trackLectureWatch5Min(slug, lectureId, signedIn);
      }
    },
    [slug, lectureId, signedIn]
  );
}
