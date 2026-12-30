"use client";

import { useViewerLocale } from "@/ui/hooks/use-viewer-locale";
import { type DateStyle, eventLocale, formatDate, formatNumber } from "@/lib/dates/locale-format";

/**
 * A date in the viewer's own zone and locale, for server components.
 * Renders a stable India-time label first so hydration matches.
 * `event` keeps a date-only event (midnight IST) on its India calendar day.
 */
export function LocalDate({
  value,
  event = false,
  fallback = "",
  ...style
}: DateStyle & { value: Date | string | number | null | undefined; event?: boolean; fallback?: string }) {
  const viewer = useViewerLocale();
  const opts = event ? eventLocale(value, viewer) : viewer;
  const label = formatDate(value, style, opts) ?? fallback;
  const iso = value ? new Date(value) : null;
  return (
    <time dateTime={iso && !Number.isNaN(iso.getTime()) ? iso.toISOString() : undefined} suppressHydrationWarning>
      {label}
    </time>
  );
}

/** A number grouped for the viewer's locale (1,00,000 in India, 100,000 in the US). */
export function LocalNumber({ value }: { value: number }) {
  const { locale } = useViewerLocale();
  return <>{formatNumber(value, locale)}</>;
}
