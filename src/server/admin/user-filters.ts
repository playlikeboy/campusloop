/**
 * Parse and validate the /admin/users query string into a typed filter. Pure:
 * the SQL is built from this object in src/server/admin/queries/users.ts, so a bad
 * or hostile query string can only ever fall back to a default.
 */

export const USER_SORTS = ["recent", "oldest", "active", "points", "name"] as const;
export type UserSort = (typeof USER_SORTS)[number];

export const USER_STATUS = ["all", "active", "suspended", "banned", "shadow"] as const;
export const VERIFIED = ["all", "yes", "no"] as const;
export const ONBOARDING = ["all", "done", "pending"] as const;
export const SOURCES = ["all", "invited", "direct"] as const;
export const ACTIVE_WITHIN = [0, 1, 7, 30] as const;
export const DORMANT = [0, 7, 30] as const;

export type UserFilters = {
  q: string;
  college: string | null;
  /** College country: ISO alpha-2 ("IN", "US"), "INTL" for outside India, or null for any. */
  country: string | null;
  verified: (typeof VERIFIED)[number];
  onboarding: (typeof ONBOARDING)[number];
  status: (typeof USER_STATUS)[number];
  source: (typeof SOURCES)[number];
  /** Seen within N days; 0 = any. */
  activeWithin: (typeof ACTIVE_WITHIN)[number];
  /** Not seen for N days; 0 = any. */
  dormant: (typeof DORMANT)[number];
  sort: UserSort;
  dir: "asc" | "desc";
  page: number;
  pageSize: number;
};

export const DEFAULT_FILTERS: UserFilters = {
  q: "",
  college: null,
  country: null,
  verified: "all",
  onboarding: "all",
  status: "all",
  source: "all",
  activeWithin: 0,
  dormant: 0,
  sort: "recent",
  dir: "desc",
  page: 1,
  pageSize: 25,
};

type Params = Record<string, string | string[] | undefined>;

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function pick<T extends string | number>(value: string | undefined, allowed: readonly T[], fallback: NoInfer<T>): T {
  if (value === undefined) return fallback;
  const hit = allowed.find((a) => String(a) === value);
  return hit ?? fallback;
}

/** Ids are uuids or slug-like keys: letters, digits, dash, underscore. */
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function parseUserFilters(params: Params, opts: { maxPageSize?: number } = {}): UserFilters {
  const max = opts.maxPageSize ?? 100;
  const rawQ = (one(params.q) ?? "").trim();
  // Strip SQL LIKE wildcards so "%" cannot widen the search; leading @ is a username hint.
  const q = rawQ.replace(/[%_\\]/g, " ").replace(/^@/, "").replace(/\s+/g, " ").slice(0, 80).trim();
  const college = one(params.college);
  const page = Math.max(1, Math.min(10_000, Math.floor(Number(one(params.page))) || 1));
  const size = Math.floor(Number(one(params.size)));
  return {
    q,
    college: college && ID_RE.test(college) ? college : null,
    country: parseCountry(one(params.country)),
    verified: pick(one(params.verified), VERIFIED, "all"),
    onboarding: pick(one(params.onboarding), ONBOARDING, "all"),
    status: pick(one(params.status), USER_STATUS, "all"),
    source: pick(one(params.source), SOURCES, "all"),
    activeWithin: pick(one(params.active), ACTIVE_WITHIN, 0 as const),
    dormant: pick(one(params.dormant), DORMANT, 0 as const),
    sort: pick(one(params.sort), USER_SORTS, "recent"),
    dir: one(params.dir) === "asc" ? "asc" : one(params.dir) === "desc" ? "desc" : defaultDir(pick(one(params.sort), USER_SORTS, "recent")),
    page,
    pageSize: Number.isFinite(size) && size > 0 ? Math.min(max, size) : DEFAULT_FILTERS.pageSize,
  };
}

/** "us" -> "US", "intl" -> "INTL"; anything else -> null. */
function parseCountry(value: string | undefined): string | null {
  const v = (value ?? "").trim().toUpperCase();
  return v === "INTL" || /^[A-Z]{2}$/.test(v) ? v : null;
}

function defaultDir(sort: UserSort): "asc" | "desc" {
  return sort === "oldest" || sort === "name" ? "asc" : "desc";
}

/** Back to a query string, leaving out defaults so URLs stay short. */
export function filtersToSearch(f: Partial<UserFilters>): string {
  const p = new URLSearchParams();
  const d = DEFAULT_FILTERS;
  if (f.q) p.set("q", f.q);
  if (f.college) p.set("college", f.college);
  if (f.country) p.set("country", f.country);
  if (f.verified && f.verified !== d.verified) p.set("verified", f.verified);
  if (f.onboarding && f.onboarding !== d.onboarding) p.set("onboarding", f.onboarding);
  if (f.status && f.status !== d.status) p.set("status", f.status);
  if (f.source && f.source !== d.source) p.set("source", f.source);
  if (f.activeWithin) p.set("active", String(f.activeWithin));
  if (f.dormant) p.set("dormant", String(f.dormant));
  if (f.sort && f.sort !== d.sort) p.set("sort", f.sort);
  if (f.dir && f.sort && f.dir !== defaultDir(f.sort)) p.set("dir", f.dir);
  if (f.page && f.page > 1) p.set("page", String(f.page));
  if (f.pageSize && f.pageSize !== d.pageSize) p.set("size", String(f.pageSize));
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** How many filters differ from the default (for the "N filters" chip). */
export function activeFilterCount(f: UserFilters): number {
  let n = 0;
  if (f.q) n++;
  if (f.college) n++;
  if (f.country) n++;
  if (f.verified !== "all") n++;
  if (f.onboarding !== "all") n++;
  if (f.status !== "all") n++;
  if (f.source !== "all") n++;
  if (f.activeWithin) n++;
  if (f.dormant) n++;
  return n;
}

/** CSV cell: quote when needed and defuse spreadsheet formulas (=, +, -, @). */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? "" : value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return [header.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\n");
}
