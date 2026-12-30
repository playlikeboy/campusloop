import { countryName, inPlace } from "@/lib/country";

/** Page size shared by the server-rendered directory and the client fetcher so `?page=N` means the same rows in both. */
export const COLLEGES_PAGE_SIZE = 50;

export const COLLEGE_DIRECTORY_STATES = [
  "Delhi",
  "Maharashtra",
  "Karnataka",
  "Tamil Nadu",
  "Telangana",
  "Uttar Pradesh",
  "West Bengal",
  "Gujarat",
  "Rajasthan",
  "Punjab",
  "Kerala",
  "Jharkhand",
  "Madhya Pradesh",
  "Odisha",
  "Bihar",
  "Assam",
  "Haryana",
  "Andhra Pradesh",
] as const;

/** A country gets state pages from this many listed colleges. */
export const STATE_PAGES_MIN_COUNTRY = 300;

/** A state gets a page from this many listed colleges, so no page is thin. */
export const STATE_PAGE_MIN_COLLEGES = 10;

/** The place a listing is filtered to, for use after "in": "Texas, United States", "Delhi", "the United States". */
export function directoryPlace(state: string | null, country: string | null): string | null {
  const inState = state && state !== "ALL" ? state : null;
  if (inState) return country ? `${inState}, ${countryName(country)}` : inState;
  return country ? inPlace(countryName(country)) : null;
}

/** Builds the `/colleges` URL for a page and optional state or country filter; `undefined` keys are dropped. */
export function collegesHref(params: {
  page?: number;
  state?: string | null;
  /** ISO alpha-2 code. */
  country?: string | null;
}): string {
  const search = new URLSearchParams();
  if (params.state && params.state !== "ALL") search.set("state", params.state);
  if (params.country) search.set("country", params.country);
  if (params.page && params.page > 1) search.set("page", String(params.page));
  const query = search.toString();
  return query ? `/colleges?${query}` : "/colleges";
}
