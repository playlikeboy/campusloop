/**
 * Country helpers for colleges (institutions.country_code, ISO 3166-1 alpha-2).
 * India is the home market, so UI shows a country badge only for other countries.
 */

export const HOME_COUNTRY_CODE = "IN";

/** "us" / " US " -> "US"; anything that is not two letters -> null. */
export function normalizeCountryCode(code: string | null | undefined): string | null {
  const clean = (code ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(clean) ? clean : null;
}

/**
 * Flag emoji for an ISO alpha-2 code, built from regional indicator symbols:
 * "US" -> "🇺🇸", "gb" -> "🇬🇧". Empty string for an invalid code.
 */
export function countryFlag(code: string | null | undefined): string {
  const clean = normalizeCountryCode(code);
  if (!clean) return "";
  const base = 0x1f1e6; // REGIONAL INDICATOR SYMBOL LETTER A
  return String.fromCodePoint(base + clean.charCodeAt(0) - 65, base + clean.charCodeAt(1) - 65);
}

let displayNames: Intl.DisplayNames | null | undefined;

/** English country name for a code: "US" -> "United States". Falls back to the given name, then the code. */
export function countryName(code: string | null | undefined, fallback?: string | null): string {
  const clean = normalizeCountryCode(code);
  if (!clean) return fallback?.trim() || "";
  if (displayNames === undefined) {
    try {
      displayNames = new Intl.DisplayNames(["en"], { type: "region" });
    } catch {
      displayNames = null;
    }
  }
  try {
    const name = displayNames?.of(clean);
    if (name && name !== clean) return name;
  } catch {
    // Unknown region code: use the fallback below.
  }
  return fallback?.trim() || clean;
}

/** True when a college should carry a country badge (it is outside India). */
export function isForeignCountry(code: string | null | undefined): boolean {
  const clean = normalizeCountryCode(code);
  return clean !== null && clean !== HOME_COUNTRY_CODE;
}

/** "🇺🇸 United States", or "" for India and invalid codes. */
export function countryBadgeLabel(code: string | null | undefined, fallbackName?: string | null): string {
  if (!isForeignCountry(code)) return "";
  return `${countryFlag(code)} ${countryName(code, fallbackName)}`;
}

/**
 * Where a college is, for a one-line subtitle: "Pune, Maharashtra", "Massachusetts".
 * Indian colleges with no place fall back to "India". Foreign ones fall back to
 * their country name, or to "" with `badged` (a CountryBadge already names it).
 */
export function collegePlace(
  college: {
    district?: string | null;
    state?: string | null;
    countryCode?: string | null;
    country?: string | null;
  },
  opts: { badged?: boolean } = {}
): string {
  const place = [college.district, college.state].filter(Boolean).join(", ");
  if (place) return place;
  if (isForeignCountry(college.countryCode)) return opts.badged ? "" : countryName(college.countryCode, college.country);
  return college.country?.trim() || "India";
}

/** Countries English writes with "the": "in the United States", "in the Netherlands". */
const THE_COUNTRIES = /^(United States|United Kingdom|United Arab Emirates|Netherlands|Philippines|Czech Republic|Dominican Republic|Bahamas|Gambia|Maldives|Central African Republic|Democratic Republic of the Congo|Republic of the Congo|Ivory Coast|Solomon Islands|Marshall Islands)$/;

/** A place for use after "in": adds "the" when the place is just such a country name. */
export function inPlace(place: string): string {
  return THE_COUNTRIES.test(place) ? `the ${place}` : place;
}
