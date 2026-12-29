/**
 * Turns player ticks into the two numbers we follow: a lecture really started,
 * and five minutes watched in one visit. Seeking does not count as watching.
 */

const FIVE_MINUTES = 5 * 60;
/** The player reports about every 5 s. At 2x speed that is 10 s of video, so a bigger jump is a seek. */
const MAX_TICK_SEC = 15;

export interface WatchState {
  lectureId: string | null;
  /** Last reported position in the current lecture. */
  lastSec: number | null;
  /** Seconds watched in this visit, over all lectures. */
  watchedSec: number;
  started: boolean;
  fiveMinutes: boolean;
}

export type WatchEvent = "start" | "five_minutes";

export const EMPTY_WATCH: WatchState = {
  lectureId: null,
  lastSec: null,
  watchedSec: 0,
  started: false,
  fiveMinutes: false,
};

export function watchTick(state: WatchState, lectureId: string, sec: number): { state: WatchState; events: WatchEvent[] } {
  const same = state.lectureId === lectureId;
  const last = same ? state.lastSec : null;
  const started = same && state.started;
  const step = last === null ? 0 : sec - last;
  const watched = step > 0 && step <= MAX_TICK_SEC ? step : 0;
  const watchedSec = state.watchedSec + watched;

  const events: WatchEvent[] = [];
  if (!started && watched > 0) events.push("start");
  if (!state.fiveMinutes && watchedSec >= FIVE_MINUTES) events.push("five_minutes");

  return {
    state: {
      lectureId,
      lastSec: sec,
      watchedSec,
      started: started || watched > 0,
      fiveMinutes: state.fiveMinutes || watchedSec >= FIVE_MINUTES,
    },
    events,
  };
}
