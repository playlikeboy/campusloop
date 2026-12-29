/**
 * Pure helpers behind the shared lecture video player
 * (src/components/video-player). No DOM, no React: everything here is unit tested.
 */

/** Playback speeds offered in the speed menu, slowest first. */
export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;

/** Seconds a double tap or the J/L keys skip. */
export const SKIP_SECONDS = 10;

/** "1:05", "12:00", "1:02:03". Bad input reads as 0:00. */
export function formatTime(input: number): string {
  const total = Number.isFinite(input) && input > 0 ? Math.floor(input) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Spoken form for aria-valuetext: "1 minute 5 seconds". */
export function spokenTime(input: number): string {
  const total = Number.isFinite(input) && input > 0 ? Math.floor(input) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  const parts: string[] = [];
  if (h) parts.push(part(h, "hour"));
  if (m) parts.push(part(m, "minute"));
  if (s || parts.length === 0) parts.push(part(s, "second"));
  return parts.join(" ");
}

/** "1x", "1.25x", "0.5x". */
export function formatSpeed(rate: number): string {
  return `${Number(rate.toFixed(2))}x`;
}

/** Nearest offered speed to an arbitrary rate (e.g. one restored from storage). */
export function snapSpeed(rate: number): number {
  if (!Number.isFinite(rate)) return 1;
  let best: number = SPEEDS[0];
  for (const s of SPEEDS) if (Math.abs(s - rate) < Math.abs(best - rate)) best = s;
  return best;
}

/**
 * Next speed up (dir 1) or down (dir -1). Stops at the ends rather than
 * wrapping, so holding ">" never jumps from 2x back to 0.5x.
 */
export function stepSpeed(rate: number, dir: 1 | -1): number {
  const i = SPEEDS.indexOf(snapSpeed(rate) as (typeof SPEEDS)[number]);
  const next = Math.min(SPEEDS.length - 1, Math.max(0, i + dir));
  return SPEEDS[next];
}

/** Tapping the speed button cycles through every speed and wraps from 2x to 0.5x. */
export function cycleSpeed(rate: number): number {
  const i = SPEEDS.indexOf(snapSpeed(rate) as (typeof SPEEDS)[number]);
  return SPEEDS[(i + 1) % SPEEDS.length];
}

/** Clamp a seek target into [0, duration]. Unknown duration only clamps at 0. */
export function clampTime(t: number, duration: number): number {
  if (!Number.isFinite(t) || t < 0) return 0;
  if (Number.isFinite(duration) && duration > 0) return Math.min(t, duration);
  return t;
}

/** Which third of the player a tap landed in: double taps on the sides skip. */
export function tapZone(x: number, width: number): "back" | "middle" | "forward" {
  if (!(width > 0)) return "middle";
  const f = x / width;
  if (f < 0.35) return "back";
  if (f > 0.65) return "forward";
  return "middle";
}

/** Fraction [0,1] of a pointer position along a track. */
export function fractionAt(clientX: number, left: number, width: number): number {
  if (!(width > 0)) return 0;
  return Math.min(1, Math.max(0, (clientX - left) / width));
}

// ─── Resume position storage ────────────────────────────────────────────────

/** The part of Storage this module needs, so tests can pass a plain object. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const RESUME_STORAGE_KEY = "cl_video_resume_v1";
/** Entries kept; the oldest are dropped past this. */
export const RESUME_MAX_ENTRIES = 200;
/** Positions under this are not worth resuming. */
export const RESUME_MIN_SECONDS = 5;
/** Within this many seconds of the end, the video counts as finished and restarts. */
export const RESUME_END_MARGIN = 15;

interface ResumeEntry {
  /** Position in seconds. */
  t: number;
  /** Duration in seconds, 0 if unknown. */
  d: number;
  /** Last write, ms since epoch. */
  at: number;
}
type ResumeMap = Record<string, ResumeEntry>;

function readMap(store: KeyValueStore): ResumeMap {
  try {
    const raw = store.getItem(RESUME_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as ResumeMap) : {};
  } catch {
    return {};
  }
}

function writeMap(store: KeyValueStore, map: ResumeMap) {
  try {
    store.setItem(RESUME_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Quota or private mode: resuming is a nicety, never an error.
  }
}

/** Saved position for a video, or 0 when there is nothing worth resuming. */
export function readResume(store: KeyValueStore | null | undefined, id: string): number {
  if (!store || !id) return 0;
  const e = readMap(store)[id];
  if (!e || !Number.isFinite(e.t) || e.t < RESUME_MIN_SECONDS) return 0;
  if (e.d > 0 && e.t >= e.d - RESUME_END_MARGIN) return 0;
  return e.t;
}

/**
 * Save a position. Near the start or the end the entry is removed instead, so
 * a finished video starts over next time. Keeps the newest RESUME_MAX_ENTRIES.
 */
export function writeResume(
  store: KeyValueStore | null | undefined,
  id: string,
  t: number,
  d: number,
  now: number = Date.now()
): void {
  if (!store || !id || !Number.isFinite(t)) return;
  const map = readMap(store);
  const finished = d > 0 && t >= d - RESUME_END_MARGIN;
  if (t < RESUME_MIN_SECONDS || finished) {
    if (!(id in map)) return;
    delete map[id];
    writeMap(store, map);
    return;
  }
  map[id] = { t: Math.floor(t), d: Number.isFinite(d) && d > 0 ? Math.floor(d) : 0, at: now };
  const ids = Object.keys(map);
  if (ids.length > RESUME_MAX_ENTRIES) {
    ids
      .sort((a, b) => map[a].at - map[b].at)
      .slice(0, ids.length - RESUME_MAX_ENTRIES)
      .forEach((k) => {
        delete map[k];
      });
  }
  writeMap(store, map);
}

/** Forget a video's position (e.g. after it ends). */
export function clearResume(store: KeyValueStore | null | undefined, id: string): void {
  if (!store || !id) return;
  const map = readMap(store);
  if (!(id in map)) return;
  delete map[id];
  writeMap(store, map);
}

/** A saved point near the end means the video was finished, so opening it again starts it over. */
export function resumePoint(savedSec: number | undefined, durationSec: number): number {
  if (!savedSec || savedSec < 0) return 0;
  return durationSec > 0 && savedSec >= durationSec * 0.9 ? 0 : savedSec;
}

/**
 * Where playback should start: an explicit start (a ?t= link, a note's
 * timestamp) wins, then this device's saved spot, then a fallback such as the
 * server-side lecture position.
 */
export function pickStart(explicit: number | undefined, local: number, fallback: number | undefined): number {
  if (explicit && explicit > 0) return explicit;
  if (local > 0) return local;
  return fallback && fallback > 0 ? fallback : 0;
}
