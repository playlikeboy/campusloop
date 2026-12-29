/** India time for reminders. No other imports, so the browser can use it too. */

const IST_OFFSET_MIN = 5 * 60 + 30;
const DAY_MS = 86_400_000;

export interface IstInfo {
  /** Minutes since IST midnight, 0 to 1439. */
  minute: number;
  hour: number;
  /** 0 = Sunday. */
  weekday: number;
  /** YYYY-MM-DD */
  date: string;
  /** MM-DD */
  monthDay: string;
}

export function istInfo(now: Date): IstInfo {
  const shifted = new Date(now.getTime() + IST_OFFSET_MIN * 60_000);
  const minute = shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
  const date = shifted.toISOString().slice(0, 10);
  return { minute, hour: Math.floor(minute / 60), weekday: shifted.getUTCDay(), date, monthDay: date.slice(5) };
}

/** The instant IST midnight started the day containing `now`. */
export function istDayStart(now: Date): Date {
  const shifted = now.getTime() + IST_OFFSET_MIN * 60_000;
  return new Date(Math.floor(shifted / DAY_MS) * DAY_MS - IST_OFFSET_MIN * 60_000);
}
