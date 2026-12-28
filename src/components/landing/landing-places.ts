/**
 * The campuses in the landing story. The stories are labelled examples; the
 * cities and their local times are real.
 */
export interface StoryPlace {
  id: "pune" | "lagos" | "manchester" | "manila" | "austin";
  city: string;
  timeZone: string;
}

export const STORY_PLACES: readonly StoryPlace[] = [
  { id: "pune", city: "Pune", timeZone: "Asia/Kolkata" },
  { id: "lagos", city: "Lagos", timeZone: "Africa/Lagos" },
  { id: "manchester", city: "Manchester", timeZone: "Europe/London" },
  { id: "manila", city: "Manila", timeZone: "Asia/Manila" },
  { id: "austin", city: "Austin", timeZone: "America/Chicago" },
];

const PLACE_BY_REGION: Readonly<Record<string, StoryPlace["id"]>> = {
  Africa: "lagos",
  America: "austin",
  Atlantic: "manchester",
  Australia: "manila",
  Canada: "austin",
  Europe: "manchester",
  Pacific: "manila",
  US: "austin",
};

/** Asia is split here: South and West Asia open on Pune, East and Southeast Asia on Manila. */
const EAST_ASIA_MIN_OFFSET_HOURS = 6.5;
const HOUR_MS = 60 * 60 * 1000;

function utcOffsetHours(timeZone: string, at: Date): number {
  const inZone = new Date(at.toLocaleString("en-US", { timeZone }));
  const inUtc = new Date(at.toLocaleString("en-US", { timeZone: "UTC" }));
  return (inZone.getTime() - inUtc.getTime()) / HOUR_MS;
}

function placeIdFor(timeZone: string, at: Date): StoryPlace["id"] | undefined {
  const region = timeZone.split("/")[0];
  if (region !== "Asia") return PLACE_BY_REGION[region];
  try {
    return utcOffsetHours(timeZone, at) >= EAST_ASIA_MIN_OFFSET_HOURS ? "manila" : "pune";
  } catch {
    // Not a zone this browser knows.
    return undefined;
  }
}

/** Which place a visitor sees first, from their time zone. Unknown zones get the first one. */
export function homePlaceIndex(timeZone: string | undefined, at: Date = new Date()): number {
  const id = timeZone ? placeIdFor(timeZone, at) : undefined;
  return Math.max(
    0,
    STORY_PLACES.findIndex((place) => place.id === id)
  );
}

/** Where card `i` sits in the fan while `open` is in the middle: 0 is the middle, -1 is one to the left. */
export function deckSeat(i: number, open: number, count: number): number {
  const half = Math.floor(count / 2);
  return ((i - open + half + count) % count) - half;
}

/** "2:12 PM" or "14:12", the way the visitor's own locale writes it. */
export function placeTime(timeZone: string, at: Date, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone }).format(at);
}
