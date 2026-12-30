"use client";

import { useSyncExternalStore } from "react";
import { currencyForCountry, formatMoney, type LocaleOptions } from "@/lib/dates/locale-format";

/**
 * The viewer's own locale and time zone, from the browser.
 *
 * The server render and hydration see `{}` (no locale, no zone), which the
 * `locale-format` helpers turn into a stable India-time label, so the HTML
 * matches. Right after hydration React re-renders with the browser's values,
 * so a student in New York sees New York time in en-US format.
 */

const SERVER: LocaleOptions = {};
let cached: LocaleOptions | null = null;

function read(): LocaleOptions {
  if (cached) return cached;
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions();
    cached = {
      locale: (typeof navigator !== "undefined" && navigator.language) || resolved.locale,
      timeZone: resolved.timeZone,
    };
  } catch {
    cached = SERVER;
  }
  return cached;
}

const subscribe = () => () => {};

export function useViewerLocale(): LocaleOptions {
  return useSyncExternalStore(subscribe, read, () => SERVER);
}

/**
 * Price formatter for listings. The college's country picks the currency
 * (INR when unknown), the viewer's locale picks the digit grouping. No
 * conversion: "$45" stays "$45" for an Indian viewer.
 */
export function useMoney(): (amount: number, country?: string | null) => string {
  const { locale } = useViewerLocale();
  return (amount, country) => formatMoney(amount, currencyForCountry(country), locale);
}
