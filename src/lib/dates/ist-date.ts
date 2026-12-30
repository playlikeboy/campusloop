/**
 * Date labels in India time that come out the same on the server and in the
 * browser. `toLocaleDateString("en-IN")` depends on the runtime's time zone
 * (UTC on Cloudflare Workers) and ICU version (comma placement differs), so a
 * server-rendered label can differ from the one the browser renders and break
 * hydration. These helpers pin the zone to Asia/Kolkata and assemble the
 * string themselves.
 *
 * For labels a student reads, prefer `useViewerLocale()` with the helpers in
 * `locale-format.ts`: they switch to the viewer's own zone after hydration.
 */

import { formatDate, formatTime, formatYear, type DateStyle } from "./locale-format";

/** Year in India time. */
export function istYear(value: Date | string | number): number {
  return formatYear(value);
}

/**
 * "Wed, 10 Feb", "Wednesday, 10 February 2027", "10 Feb 2027" ...
 * Returns null for a missing or invalid date.
 */
export function istDate(value: Date | string | number | null | undefined, style: DateStyle = {}): string | null {
  return formatDate(value, style);
}

/** "4:30 pm" in India time. Returns null for a missing or invalid date. */
export function istTime(value: Date | string | number | null | undefined): string | null {
  return formatTime(value);
}
