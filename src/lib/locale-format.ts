/**
 * Dates, times, numbers and money for a worldwide audience.
 *
 * Everything takes an optional `locale` and `timeZone`. Client components get
 * both from `useViewerLocale()` (the browser's own settings). On the server and
 * during hydration they are unknown, so we fall back to India time and a
 * hand-assembled "10 Feb" style label: that string comes out the same on the
 * server (UTC, Workers ICU) and in the browser, so hydration never breaks.
 * Once hydrated, the component re-renders in the viewer's zone and locale.
 */

/** Zone used when the viewer's is unknown (server render, hydration). */
export const FALLBACK_TIME_ZONE = "Asia/Kolkata";

export type LocaleOptions = {
  /** BCP 47 tag, e.g. "en-US". Undefined = stable fallback format. */
  locale?: string;
  /** IANA zone, e.g. "America/New_York". Undefined = India time. */
  timeZone?: string;
};

type Parts = Partial<Record<Intl.DateTimeFormatPartTypes, string>>;

function toDate(value: Date | string | number | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function safeZone(timeZone: string | undefined): string {
  if (!timeZone) return FALLBACK_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return timeZone;
  } catch {
    return FALLBACK_TIME_ZONE;
  }
}

function parts(d: Date, locale: string, timeZone: string, options: Intl.DateTimeFormatOptions): Parts {
  const out: Parts = {};
  for (const p of new Intl.DateTimeFormat(locale, { timeZone, ...options }).formatToParts(d)) out[p.type] = p.value;
  return out;
}

export type DateStyle = { weekday?: "short" | "long"; month?: "short" | "long"; year?: boolean };

/**
 * "Wed, 10 Feb" (fallback) or the locale's own order, e.g. "Wed, Feb 10" for
 * en-US. Null for a missing or invalid date.
 */
export function formatDate(
  value: Date | string | number | null | undefined,
  { weekday, month = "short", year = false }: DateStyle = {},
  { locale, timeZone }: LocaleOptions = {}
): string | null {
  const d = toDate(value);
  if (!d) return null;
  const zone = safeZone(timeZone);
  const options: Intl.DateTimeFormatOptions = { weekday, day: "numeric", month, year: year ? "numeric" : undefined };
  if (locale) {
    try {
      return new Intl.DateTimeFormat(locale, { timeZone: zone, ...options }).format(d);
    } catch {
      // Unknown locale tag: fall through to the stable format.
    }
  }
  const p = parts(d, "en-IN", zone, options);
  const core = `${p.day} ${p.month}${year ? ` ${p.year}` : ""}`;
  return weekday ? `${p.weekday}, ${core}` : core;
}

/** Day number and short month on their own, for calendar tiles. */
export function dateTileParts(
  value: Date | string | number | null | undefined,
  { locale, timeZone }: LocaleOptions = {}
): { day: string; month: string } | null {
  const d = toDate(value);
  if (!d) return null;
  let p: Parts;
  try {
    p = parts(d, locale ?? "en-IN", safeZone(timeZone), { day: "numeric", month: "short" });
  } catch {
    p = parts(d, "en-IN", safeZone(timeZone), { day: "numeric", month: "short" });
  }
  return { day: p.day ?? "--", month: p.month ?? "" };
}

/** Year in the given zone. NaN for a bad date. */
export function formatYear(value: Date | string | number, { timeZone }: LocaleOptions = {}): number {
  const d = toDate(value);
  return d ? Number(parts(d, "en-IN", safeZone(timeZone), { year: "numeric" }).year) : Number.NaN;
}

/**
 * "4:30 pm" (fallback) or the locale's clock, e.g. "4:30 PM" (en-US) or
 * "16:30" (en-GB). `withZone` adds the short zone name ("EST").
 */
export function formatTime(
  value: Date | string | number | null | undefined,
  { locale, timeZone }: LocaleOptions = {},
  { withZone = false }: { withZone?: boolean } = {}
): string | null {
  const d = toDate(value);
  if (!d) return null;
  const zone = safeZone(timeZone);
  if (locale) {
    try {
      return new Intl.DateTimeFormat(locale, {
        timeZone: zone,
        hour: "numeric",
        minute: "2-digit",
        timeZoneName: withZone ? "short" : undefined,
      }).format(d);
    } catch {
      // Unknown locale tag: fall through.
    }
  }
  const p = parts(d, "en-IN", zone, { hour: "numeric", minute: "2-digit", hour12: true });
  return `${p.hour}:${p.minute} ${(p.dayPeriod ?? "").toLowerCase()}`.trim();
}

/** True when the zone is India time (either IANA name). */
export function isIndiaTimeZone(timeZone: string | undefined): boolean {
  return !timeZone || timeZone === "Asia/Kolkata" || timeZone === "Asia/Calcutta";
}

/**
 * Date-only events are stored at midnight India time. Such a date is a
 * calendar day, not an instant, so it must not drift to the day before for
 * someone in New York.
 */
export function isMidnightInIndia(value: Date | string | number | null | undefined): boolean {
  const d = toDate(value);
  if (!d) return false;
  const p = parts(d, "en-GB", FALLBACK_TIME_ZONE, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return p.hour === "00" && p.minute === "00";
}

/** Last minute of an India day (23:59 IST): how date-only events store their end. */
function isDayEndInIndia(value: Date | string | number | null | undefined): boolean {
  const d = toDate(value);
  if (!d) return false;
  const p = parts(d, "en-GB", FALLBACK_TIME_ZONE, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return p.hour === "23" && p.minute === "59";
}

/**
 * Zone to show an event date in: the viewer's own, except for a date-only
 * event (starts at midnight IST or ends at 23:59 IST), which keeps its India
 * calendar day in every zone.
 */
export function eventLocale(
  value: Date | string | number | null | undefined,
  viewer: LocaleOptions
): LocaleOptions {
  return isMidnightInIndia(value) || isDayEndInIndia(value)
    ? { locale: viewer.locale, timeZone: FALLBACK_TIME_ZONE }
    : viewer;
}

/** Plain number in the viewer's locale: 1,00,000 for en-IN, 100,000 for en-US. */
export function formatNumber(n: number, locale?: string): string {
  try {
    return new Intl.NumberFormat(locale ?? "en-IN").format(n);
  } catch {
    return new Intl.NumberFormat("en-IN").format(n);
  }
}

/* ─────────────────────────── money ─────────────────────────── */

const EURO = ["AT", "BE", "CY", "DE", "EE", "ES", "FI", "FR", "GR", "HR", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PT", "SI", "SK"];

const CURRENCY_BY_CODE: Record<string, string> = {
  IN: "INR",
  US: "USD",
  GB: "GBP",
  CA: "CAD",
  AU: "AUD",
  NZ: "NZD",
  SG: "SGD",
  AE: "AED",
  SA: "SAR",
  QA: "QAR",
  JP: "JPY",
  CN: "CNY",
  HK: "HKD",
  KR: "KRW",
  CH: "CHF",
  SE: "SEK",
  NO: "NOK",
  DK: "DKK",
  PL: "PLN",
  BD: "BDT",
  PK: "PKR",
  NP: "NPR",
  LK: "LKR",
  MY: "MYR",
  ID: "IDR",
  PH: "PHP",
  TH: "THB",
  VN: "VND",
  ZA: "ZAR",
  NG: "NGN",
  KE: "KES",
  EG: "EGP",
  BR: "BRL",
  MX: "MXN",
  ...Object.fromEntries(EURO.map((c) => [c, "EUR"])),
};

const CODE_BY_NAME: Record<string, string> = {
  india: "IN",
  "united states": "US",
  "united states of america": "US",
  usa: "US",
  "united kingdom": "GB",
  uk: "GB",
  england: "GB",
  scotland: "GB",
  wales: "GB",
  canada: "CA",
  australia: "AU",
  "new zealand": "NZ",
  singapore: "SG",
  "united arab emirates": "AE",
  uae: "AE",
  germany: "DE",
  france: "FR",
  ireland: "IE",
  netherlands: "NL",
  italy: "IT",
  spain: "ES",
  japan: "JP",
  china: "CN",
  "hong kong": "HK",
  "south korea": "KR",
  switzerland: "CH",
  sweden: "SE",
  bangladesh: "BD",
  pakistan: "PK",
  nepal: "NP",
  "sri lanka": "LK",
  malaysia: "MY",
  "south africa": "ZA",
  nigeria: "NG",
  kenya: "KE",
};

/** ISO 3166 alpha-2 code from a code or an English country name. */
export function countryCode(country: string | null | undefined): string | null {
  const raw = country?.trim();
  if (!raw) return null;
  if (/^[a-z]{2}$/i.test(raw)) return raw.toUpperCase();
  return CODE_BY_NAME[raw.toLowerCase()] ?? null;
}

/**
 * Currency a listing is priced in. Listings carry no currency column yet, so
 * the college's country decides it. Unknown or missing country means an older
 * Indian listing: INR. Prices are never converted.
 */
export function currencyForCountry(country: string | null | undefined): string {
  const code = countryCode(country);
  return (code && CURRENCY_BY_CODE[code]) || "INR";
}

/** "₹2,800", "$45", "£1,200.50". Whole amounts drop the decimals. */
export function formatMoney(amount: number, currency = "INR", locale?: string): string {
  const fractions = Number.isInteger(amount) ? 0 : 2;
  const options: Intl.NumberFormatOptions = {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: fractions,
    maximumFractionDigits: fractions,
  };
  try {
    return new Intl.NumberFormat(locale ?? (currency === "INR" ? "en-IN" : "en"), options).format(amount);
  } catch {
    return `${currency} ${formatNumber(amount, locale)}`;
  }
}

/** Just the symbol: "₹", "$", "£", "€". */
export function currencySymbol(currency = "INR", locale?: string): string {
  try {
    const p = new Intl.NumberFormat(locale ?? "en", { style: "currency", currency, currencyDisplay: "narrowSymbol" })
      .formatToParts(0)
      .find((x) => x.type === "currency");
    return p?.value ?? currency;
  } catch {
    return currency;
  }
}
