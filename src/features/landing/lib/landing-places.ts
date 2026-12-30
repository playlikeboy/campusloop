/** Cities on the landing page's row of clocks. The times are real, worked out in the visitor's browser. */
export interface ClockPlace {
  city: string;
  timeZone: string;
}

export const CLOCK_PLACES: readonly ClockPlace[] = [
  { city: "Austin", timeZone: "America/Chicago" },
  { city: "Lagos", timeZone: "Africa/Lagos" },
  { city: "Manchester", timeZone: "Europe/London" },
  { city: "Pune", timeZone: "Asia/Kolkata" },
  { city: "Manila", timeZone: "Asia/Manila" },
];

/** "2:12 PM" or "14:12", the way the visitor's own locale writes it. */
export function placeTime(timeZone: string, at: Date, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone }).format(at);
}

function hourIn(timeZone: string, at: Date): number {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone }).format(at));
}

const PARTS_OF_DAY: ReadonlyArray<readonly [untilHour: number, doing: string]> = [
  [5, "should be asleep"],
  [8, "pretending to wake up"],
  [12, "in class, on their phone"],
  [15, "at lunch"],
  [18, "done for the day"],
  [22, "out somewhere"],
  [24, "starting the assignment"],
];

/** What a student there is most likely up to, by the local hour. */
export function doingAt(timeZone: string, at: Date): string {
  const hour = hourIn(timeZone, at);
  return PARTS_OF_DAY.find(([until]) => hour < until)?.[1] ?? PARTS_OF_DAY[0][1];
}
