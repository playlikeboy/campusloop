/**
 * Import Indian and world colleges, their domains and a popularity score.
 *
 * Sources (all downloaded at run time and cached in the OS temp folder):
 *   1. Wikidata (CC0): Indian higher-education institutions with an AISHE code
 *      (P6392) or an official website (P856). Most were imported into Wikidata
 *      from the AISHE directory, so names and AISHE codes match ours.
 *   2. Hipo university-domains-list (MIT license):
 *      https://github.com/Hipo/university-domains-list
 *      ~10k universities worldwide with their email/web domains.
 *   3. Wikidata sitelink counts (CC0) for every higher-education institution
 *      with a website, matched by domain. This is `institutions.popularity`.
 *
 * Safety:
 *   - Dry run by default. Pass --apply to write.
 *   - Idempotent: rows are keyed by aishe_code (real AISHE code, "WD-Q…" or
 *     "HIPO-…"), inserts use ON CONFLICT DO NOTHING, so a re-run adds nothing new.
 *   - Never deletes, never renames, never changes an existing row except to raise
 *     its popularity (GREATEST). Existing domains are never reassigned.
 *
 * Usage:
 *   bun run scripts/import-world-colleges.ts            # dry-run summary
 *   bun run scripts/import-world-colleges.ts --apply    # write to DATABASE_URL
 *   bun run scripts/import-world-colleges.ts --refresh  # re-download sources
 *
 * Needs drizzle/manual/0034_world_colleges.sql applied first.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import postgres from "postgres";

import { loadLocalEnv } from "../src/server/platform/load-env";
import { isPublicSuffix } from "../src/lib/account/student-email-domains";

loadLocalEnv();

const APPLY = process.argv.includes("--apply");
const REFRESH = process.argv.includes("--refresh");
const USER_AGENT = "CampusLoopCollegeImport/1.0";
const CACHE_DIR = join(tmpdir(), "campusloop-college-import");
const HIPO_URL =
  "https://raw.githubusercontent.com/Hipo/university-domains-list/master/world_universities_and_domains.json";
const SPARQL_URL = "https://query.wikidata.org/sparql";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function stableId(prefix: string, value: string) {
  const hash = createHash("sha256").update(value).digest("hex").slice(0, 24);
  return `${prefix}_${hash}`;
}

function shortHash(value: string) {
  return createHash("sha256").update(value).digest("hex").slice(0, 12);
}

function slugify(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70)
    .replace(/-+$/g, "");
}

/** Lowercase, ASCII-folded, punctuation-free name for duplicate checks. */
export function normalizeName(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Name without a trailing ", City" part or "(…)" note: "Aligarh Muslim University, Aligarh" -> "aligarh muslim university". */
export function coreName(value: string) {
  return normalizeName(value.replace(/\([^)]*\)/g, " ").replace(/,[^,]*$/, ""));
}

const STATE_ALIASES: Record<string, string> = {
  "National Capital Territory of Delhi": "Delhi",
  "NCT of Delhi": "Delhi",
  Orissa: "Odisha",
  Pondicherry: "Puducherry",
};

function chunk<T>(items: T[], size: number) {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Hosts that many unrelated sites share. Never treat these as a college's own domain. */
const SHARED_HOSTS = [
  "blogspot.com",
  "blogspot.in",
  "wordpress.com",
  "google.com",
  "sites.google.com",
  "wixsite.com",
  "wix.com",
  "weebly.com",
  "facebook.com",
  "webs.com",
  "yolasite.com",
  "tripod.com",
  "angelfire.com",
  "jimdo.com",
  "github.io",
  "nic.in",
  "gov.in",
  "edu.in",
  "ac.in",
  "co.in",
  "gmail.com",
  "yahoo.com",
  "outlook.com",
  "hotmail.com",
  "linkedin.com",
  "twitter.com",
  "instagram.com",
  "youtube.com",
  "wikipedia.org",
];

/** Host of a URL or bare domain, lowercased, without "www." and port. Null if unusable. */
export function hostOf(value: string | null | undefined): string | null {
  if (!value) return null;
  let raw = value.trim().toLowerCase();
  if (!raw) return null;
  if (!/^[a-z]+:\/\//.test(raw)) raw = `http://${raw}`;
  let host: string;
  try {
    host = new URL(raw).hostname;
  } catch {
    return null;
  }
  host = host.replace(/^www\d?\./, "").replace(/\.$/, "");
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return null;
  if (isPublicSuffix(host)) return null;
  if (SHARED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return null;
  // gov.in / nic.in subdomains belong to departments, not colleges.
  if (host.endsWith(".gov.in") || host.endsWith(".nic.in")) return null;
  return host;
}

let regionNames: Intl.DisplayNames | null = null;
function countryName(code: string, fallback: string) {
  try {
    regionNames ??= new Intl.DisplayNames(["en"], { type: "region" });
    return regionNames.of(code) || fallback;
  } catch {
    return fallback;
  }
}

async function cached(name: string, load: () => Promise<string>): Promise<string> {
  mkdirSync(CACHE_DIR, { recursive: true });
  const path = join(CACHE_DIR, name);
  if (!REFRESH && existsSync(path)) return readFileSync(path, "utf8");
  const body = await load();
  writeFileSync(path, body);
  return body;
}

async function sparql(query: string): Promise<Record<string, string>[]> {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(SPARQL_URL, {
      method: "POST",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/sparql-results+json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ query }),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        results: { bindings: Record<string, { value: string }>[] };
      };
      return json.results.bindings.map((b) =>
        Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value]))
      );
    }
    const wait = res.status === 429 ? 60_000 : 5_000 * attempt;
    console.warn(`  Wikidata ${res.status}, retrying in ${wait / 1000}s (attempt ${attempt}/4)`);
    await new Promise((r) => setTimeout(r, wait));
  }
  throw new Error("Wikidata query failed after 4 attempts");
}

const qid = (uri: string) => uri.replace("http://www.wikidata.org/entity/", "");

// ---------------------------------------------------------------------------
// Source loading
// ---------------------------------------------------------------------------

type HipoRow = {
  name: string;
  country: string;
  alpha_two_code: string;
  "state-province": string | null;
  domains: string[];
  web_pages: string[];
};

async function loadHipo(): Promise<HipoRow[]> {
  const body = await cached("hipo.json", async () => {
    const res = await fetch(HIPO_URL, { headers: { "User-Agent": USER_AGENT } });
    if (!res.ok) throw new Error(`Hipo download failed: ${res.status}`);
    return res.text();
  });
  return JSON.parse(body) as HipoRow[];
}

type WikidataIndia = {
  qid: string;
  name: string;
  hosts: string[];
  website: string | null;
  sitelinks: number;
  aishe: string | null;
  locs: string[];
  year: number | null;
};

async function loadWikidataIndia(): Promise<WikidataIndia[]> {
  const body = await cached("wikidata-india.json", async () => {
    // Every higher-education institution in India with an AISHE code or a website.
    const rows = await sparql(`
      SELECT ?u ?label ?w ?s ?loc ?d ?aishe WHERE {
        ?u wdt:P31/wdt:P279* wd:Q38723; wdt:P17 wd:Q668; wikibase:sitelinks ?s.
        ?u rdfs:label ?label FILTER(lang(?label) = "en")
        OPTIONAL { ?u wdt:P856 ?w }
        OPTIONAL { ?u wdt:P6392 ?aishe }
        FILTER(BOUND(?w) || BOUND(?aishe))
        OPTIONAL { ?u wdt:P131 ?loc }
        OPTIONAL { ?u wdt:P571 ?d }
      }`);
    return JSON.stringify(rows);
  });
  const rows = JSON.parse(body) as Record<string, string>[];
  const byId = new Map<string, WikidataIndia>();
  for (const r of rows) {
    const id = qid(r.u);
    let item = byId.get(id);
    if (!item) {
      item = {
        qid: id,
        name: r.label.trim(),
        hosts: [],
        website: null,
        sitelinks: Number(r.s) || 0,
        aishe: null,
        locs: [],
        year: null,
      };
      byId.set(id, item);
    }
    const host = hostOf(r.w);
    if (host && !item.hosts.includes(host)) item.hosts.push(host);
    if (!item.website && r.w && host) item.website = r.w;
    if (r.aishe && !item.aishe) item.aishe = r.aishe.trim().toUpperCase();
    if (r.loc) {
      const loc = qid(r.loc);
      if (!item.locs.includes(loc)) item.locs.push(loc);
    }
    if (r.d && !item.year) {
      const y = Number.parseInt(r.d.slice(0, 4), 10);
      if (y > 1000 && y <= new Date().getFullYear()) item.year = y;
    }
  }
  return [...byId.values()];
}

/** Wikidata location item -> { label, state } for Indian locations, batched. */
async function loadLocations(locIds: string[]): Promise<Map<string, { label: string; state: string | null }>> {
  const body = await cached(`wikidata-india-locations-${locIds.length}.json`, async () => {
    const out: Record<string, string>[] = [];
    for (const batch of chunk(locIds, 200)) {
      const values = batch.map((id) => `wd:${id}`).join(" ");
      const rows = await sparql(`
        SELECT ?loc ?locLabel (SAMPLE(?stLabel) AS ?state) WHERE {
          VALUES ?loc { ${values} }
          ?loc rdfs:label ?locLabel FILTER(lang(?locLabel) = "en")
          OPTIONAL {
            ?loc wdt:P131* ?st. ?st wdt:P31 ?stt.
            VALUES ?stt { wd:Q131541 wd:Q12443800 wd:Q467745 }
            FILTER NOT EXISTS { ?st wdt:P576 ?dissolved }
            ?st rdfs:label ?stLabel FILTER(lang(?stLabel) = "en")
          }
        } GROUP BY ?loc ?locLabel`);
      out.push(...rows);
      await new Promise((r) => setTimeout(r, 1000));
    }
    return JSON.stringify(out);
  });
  const map = new Map<string, { label: string; state: string | null }>();
  for (const r of JSON.parse(body) as Record<string, string>[]) {
    const state = r.state ? (STATE_ALIASES[r.state] ?? r.state) : null;
    map.set(qid(r.loc), { label: r.locLabel, state });
  }
  return map;
}

/** host -> highest Wikidata sitelink count among institutions using that website. */
async function loadWorldPopularity(): Promise<Map<string, number>> {
  const body = await cached("wikidata-world-sitelinks.json", async () => {
    const rows = await sparql(`
      SELECT ?w ?s WHERE {
        ?u wdt:P31/wdt:P279* wd:Q38723; wdt:P856 ?w; wikibase:sitelinks ?s.
        FILTER(?s >= 1)
      }`);
    return JSON.stringify(rows);
  });
  const map = new Map<string, number>();
  for (const r of JSON.parse(body) as Record<string, string>[]) {
    const host = hostOf(r.w);
    const s = Number(r.s) || 0;
    if (host && s > (map.get(host) ?? 0)) map.set(host, s);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

type NewRow = {
  id: string;
  aishe_code: string;
  name: string;
  slug: string;
  state: string | null;
  district: string | null;
  website: string | null;
  website_domain: string | null;
  year_of_establishment: number | null;
  country: string;
  country_code: string;
  source: string;
  popularity: number;
};

type NewDomain = {
  id: string;
  institution_id: string;
  domain: string;
  domain_type: "EMAIL" | "WEBSITE";
  verification_status: "AUTO_IMPORTED";
};

function isUsableName(name: string) {
  if (name.length < 4 || name.length > 200) return false;
  // Wikidata's "higher education" tree catches a few schools; keep "School of …", business/law/medical schools.
  if (/\bschool\b/i.test(name) && !/(school of|business school|law school|medical school|graduate school|management school)/i.test(name)) {
    return false;
  }
  if (/^Q\d+$/.test(name)) return false;
  if (!/[A-Za-zÀ-ɏЀ-ӿ؀-ۿऀ-෿぀-鿿가-힯]{3}/.test(name)) return false;
  return true;
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL ?? process.env.DB_URL;
  if (!databaseUrl) throw new Error("Missing DATABASE_URL / DB_URL");
  const sql = postgres(databaseUrl, { max: 1, prepare: false });

  console.log(`Mode: ${APPLY ? "APPLY (writes to the database)" : "DRY RUN (no writes)"}`);
  console.log("1. Loading sources...");
  const [hipo, wdIndia, worldPop] = await Promise.all([loadHipo(), loadWikidataIndia(), loadWorldPopularity()]);
  const allLocs = [...new Set(wdIndia.flatMap((i) => i.locs))].sort();
  const locations = await loadLocations(allLocs);
  console.log(
    `   Hipo ${hipo.length}, Wikidata India ${wdIndia.length}, Wikidata sitelink hosts ${worldPop.size}, locations ${locations.size}`
  );

  console.log("2. Loading existing institutions and domains...");
  const existing = await sql<
    {
      id: string;
      aishe_code: string;
      name: string;
      slug: string;
      state: string | null;
      website_domain: string | null;
      country_code: string;
      popularity: number;
    }[]
  >`select id, aishe_code, name, slug, state, website_domain, country_code, popularity from institutions`;
  const existingDomains = await sql<{ domain: string; institution_id: string }[]>`
    select domain, institution_id from institution_domains`;

  const byAishe = new Map<string, string>();
  const byDomain = new Map<string, string>(); // domain -> institution id (DB + planned)
  const byNameState = new Map<string, string>();
  const byNameCountry = new Map<string, string>();
  const byCoreCountry = new Map<string, string | null>(); // null = ambiguous
  const nameCount = new Map<string, number>();
  const usedSlugs = new Set<string>();
  const domainsOf = new Map<string, Set<string>>(); // institution id -> hosts (for popularity)

  const addCore = (name: string, cc: string, instId: string) => {
    const k = `${coreName(name)}|${cc}`;
    if (byCoreCountry.has(k) && byCoreCountry.get(k) !== instId) byCoreCountry.set(k, null);
    else byCoreCountry.set(k, instId);
  };
  const addHost = (instId: string, host: string) => {
    let set = domainsOf.get(instId);
    if (!set) domainsOf.set(instId, (set = new Set()));
    set.add(host);
  };

  for (const e of existing) {
    byAishe.set(e.aishe_code.toUpperCase(), e.id);
    usedSlugs.add(e.slug);
    const n = normalizeName(e.name);
    byNameState.set(`${n}|${normalizeName(e.state ?? "")}`, e.id);
    byNameCountry.set(`${n}|${e.country_code}`, e.id);
    nameCount.set(`${n}|${e.country_code}`, (nameCount.get(`${n}|${e.country_code}`) ?? 0) + 1);
    addCore(e.name, e.country_code, e.id);
    const host = hostOf(e.website_domain);
    if (host) {
      if (!byDomain.has(host)) byDomain.set(host, e.id);
      addHost(e.id, host);
    }
  }
  const dbDomains = new Set<string>();
  for (const d of existingDomains) {
    const dom = d.domain.toLowerCase().trim();
    dbDomains.add(dom);
    byDomain.set(dom, d.institution_id);
    addHost(d.institution_id, dom);
  }
  const existingIds = new Set(existing.map((e) => e.id));

  const newRows: NewRow[] = [];
  const newDomains: NewDomain[] = [];
  const claimedDomains = new Set<string>(dbDomains);
  const popularityFor = new Map<string, number>(); // institution id -> popularity from item itself

  const uniqueSlug = (name: string, cc: string, key: string) => {
    let base = slugify(name) || `college-${shortHash(key).slice(0, 6)}`;
    if (base.length < 3) base = `${base}-${cc.toLowerCase()}`;
    let slug = base;
    if (usedSlugs.has(slug)) slug = `${base}-${cc.toLowerCase()}`;
    if (usedSlugs.has(slug)) slug = `${base}-${shortHash(key).slice(0, 6)}`;
    usedSlugs.add(slug);
    return slug;
  };

  const planDomain = (instId: string, host: string, type: "EMAIL" | "WEBSITE") => {
    addHost(instId, host);
    if (claimedDomains.has(host)) return;
    claimedDomains.add(host);
    newDomains.push({
      id: stableId("domain", host),
      institution_id: instId,
      domain: host,
      domain_type: type,
      verification_status: "AUTO_IMPORTED",
    });
  };

  const bumpPopularity = (instId: string, value: number) => {
    if (value > (popularityFor.get(instId) ?? 0)) popularityFor.set(instId, value);
  };

  // ---- 3. Wikidata India ---------------------------------------------------
  console.log("3. Matching Wikidata India...");
  // A host that several institutions list (an affiliating university's site,
  // a shared portal) is not any single college's domain.
  const wdHostCount = new Map<string, number>();
  for (const item of wdIndia) for (const h of item.hosts) wdHostCount.set(h, (wdHostCount.get(h) ?? 0) + 1);
  // Prefer better-known items when two share an AISHE code.
  wdIndia.sort((a, b) => b.sitelinks - a.sitelinks);
  const seenAishe = new Set<string>();
  const india = { matchedAishe: 0, matchedDomain: 0, matchedName: 0, inserted: 0, skippedName: 0, dupAishe: 0 };

  for (const item of wdIndia) {
    if (!isUsableName(item.name)) {
      india.skippedName++;
      continue;
    }
    const ownHosts = item.hosts.filter((h) => (wdHostCount.get(h) ?? 0) === 1);
    const loc = item.locs.map((l) => locations.get(l)).find(Boolean);
    const state = item.locs.map((l) => locations.get(l)?.state).find(Boolean) ?? null;
    const district = loc && loc.label !== state ? loc.label : null;

    let matchId: string | undefined;
    if (item.aishe) {
      if (seenAishe.has(item.aishe)) {
        india.dupAishe++;
        continue;
      }
      seenAishe.add(item.aishe);
      matchId = byAishe.get(item.aishe);
      if (matchId) india.matchedAishe++;
    }
    if (!matchId) {
      matchId = ownHosts.map((h) => byDomain.get(h)).find(Boolean);
      if (matchId) india.matchedDomain++;
    }
    if (!matchId) {
      const n = normalizeName(item.name);
      matchId = byNameState.get(`${n}|${normalizeName(state ?? "")}`);
      if (!matchId && !state && (nameCount.get(`${n}|IN`) ?? 0) === 1) matchId = byNameCountry.get(`${n}|IN`);
      if (matchId) india.matchedName++;
    }

    if (matchId) {
      bumpPopularity(matchId, item.sitelinks);
      for (const h of ownHosts) {
        // Only add a domain to an existing row if no other row owns it.
        if (!byDomain.has(h)) {
          byDomain.set(h, matchId);
          planDomain(matchId, h, "WEBSITE");
        }
      }
      continue;
    }

    const aishe = item.aishe ?? `WD-${item.qid}`;
    const id = stableId("inst", aishe);
    const websiteDomain = ownHosts[0] ?? null;
    const row: NewRow = {
      id,
      aishe_code: aishe,
      name: item.name,
      slug: uniqueSlug(item.name, "IN", aishe),
      state,
      district,
      website: websiteDomain ? item.website : null,
      website_domain: websiteDomain,
      year_of_establishment: item.year,
      country: "India",
      country_code: "IN",
      source: "wikidata_india",
      popularity: item.sitelinks,
    };
    newRows.push(row);
    india.inserted++;
    byAishe.set(aishe, id);
    const n = normalizeName(item.name);
    byNameState.set(`${n}|${normalizeName(state ?? "")}`, id);
    if (!byNameCountry.has(`${n}|IN`)) byNameCountry.set(`${n}|IN`, id);
    nameCount.set(`${n}|IN`, (nameCount.get(`${n}|IN`) ?? 0) + 1);
    addCore(item.name, "IN", id);
    for (const h of ownHosts) {
      if (!byDomain.has(h)) {
        byDomain.set(h, id);
        planDomain(id, h, "WEBSITE");
      }
    }
  }

  // ---- 4. Hipo world (India included) --------------------------------------
  console.log("4. Matching Hipo world list...");
  const hipoHostCount = new Map<string, number>();
  for (const r of hipo) {
    for (const d of r.domains ?? []) {
      const h = hostOf(d);
      if (h) hipoHostCount.set(h, (hipoHostCount.get(h) ?? 0) + 1);
    }
  }
  const world = { matchedDomain: 0, matchedName: 0, inserted: 0, skippedName: 0, dupInFile: 0, skippedIndia: 0 };
  const insertedByCountry = new Map<string, number>();
  const hipoSeen = new Set<string>();

  for (const r of hipo) {
    const name = (r.name ?? "").trim().replace(/\s+/g, " ");
    const cc = (r.alpha_two_code ?? "").trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(cc) || !isUsableName(name)) {
      world.skippedName++;
      continue;
    }
    const n = normalizeName(name);
    const key = `${n}|${cc}`;
    if (hipoSeen.has(key)) {
      world.dupInFile++;
      continue;
    }
    hipoSeen.add(key);

    const allHosts = [...new Set((r.domains ?? []).map(hostOf).filter((h): h is string => Boolean(h)))];
    // Only a host no other Hipo entry lists becomes a verification domain.
    const hosts = allHosts.filter((h) => (hipoHostCount.get(h) ?? 0) === 1);
    const webHosts = (r.web_pages ?? []).map(hostOf).filter((h): h is string => Boolean(h));

    let matchId = [...allHosts, ...webHosts].map((h) => byDomain.get(h)).find(Boolean);
    if (matchId) world.matchedDomain++;
    if (!matchId) {
      matchId = byNameCountry.get(key) ?? byCoreCountry.get(`${coreName(name)}|${cc}`) ?? undefined;
      if (matchId) world.matchedName++;
    }
    // India is covered by AISHE/Wikidata. A Hipo India entry that matches
    // nothing is almost always an old name or domain of a college we have,
    // so it only contributes domains to matches and is never inserted.
    if (!matchId && cc === "IN") {
      world.skippedIndia++;
      continue;
    }

    if (matchId) {
      for (const h of hosts) {
        if (!byDomain.has(h)) {
          byDomain.set(h, matchId);
          planDomain(matchId, h, "EMAIL");
        }
      }
      for (const h of webHosts) addHost(matchId, h);
      continue;
    }

    const aishe = `HIPO-${cc}-${shortHash(key)}`;
    const id = stableId("inst", aishe);
    const websiteDomain = hosts[0] ?? webHosts[0] ?? null;
    newRows.push({
      id,
      aishe_code: aishe,
      name,
      slug: uniqueSlug(name, cc, aishe),
      state: r["state-province"]?.trim() || null,
      district: null,
      website: r.web_pages?.[0]?.trim() || null,
      website_domain: websiteDomain,
      year_of_establishment: null,
      country: countryName(cc, r.country),
      country_code: cc,
      source: "hipo_world",
      popularity: 0,
    });
    world.inserted++;
    insertedByCountry.set(cc, (insertedByCountry.get(cc) ?? 0) + 1);
    byAishe.set(aishe, id);
    byNameCountry.set(key, id);
    addCore(name, cc, id);
    for (const h of hosts) {
      if (!byDomain.has(h)) {
        byDomain.set(h, id);
        planDomain(id, h, "EMAIL");
      }
    }
    for (const h of allHosts) if (!byDomain.has(h)) byDomain.set(h, id);
    for (const h of webHosts) addHost(id, h);
  }

  // ---- 5. Popularity --------------------------------------------------------
  console.log("5. Computing popularity from Wikidata sitelinks...");
  const popularityOf = (instId: string) => {
    let best = popularityFor.get(instId) ?? 0;
    for (const h of domainsOf.get(instId) ?? []) best = Math.max(best, worldPop.get(h) ?? 0);
    return best;
  };
  for (const row of newRows) row.popularity = Math.max(row.popularity, popularityOf(row.id));
  const existingUpdates = existing
    .map((e) => ({ id: e.id, popularity: popularityOf(e.id), current: e.popularity }))
    .filter((u) => u.popularity > u.current);

  // ---- Summary ---------------------------------------------------------------
  const indiaNew = newRows.filter((r) => r.country_code === "IN").length;
  console.log("\n=== Summary ===");
  console.log(`Existing institutions: ${existing.length}, existing domains: ${existingDomains.length}`);
  console.log(
    `Wikidata India: ${india.inserted} new, matched existing by AISHE ${india.matchedAishe}, domain ${india.matchedDomain}, name+state ${india.matchedName}; skipped ${india.skippedName} bad names, ${india.dupAishe} duplicate AISHE codes`
  );
  console.log(
    `Hipo world: ${world.inserted} new, matched existing by domain ${world.matchedDomain}, name ${world.matchedName}; skipped ${world.skippedName} bad rows, ${world.dupInFile} duplicates in file, ${world.skippedIndia} unmatched India rows`
  );
  console.log(`New institutions: ${newRows.length} (India ${indiaNew}, rest of world ${newRows.length - indiaNew})`);
  console.log(
    `Top countries (new): ${[...insertedByCountry.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([c, n]) => `${c} ${n}`)
      .join(", ")}`
  );
  console.log(
    `New domains: ${newDomains.length} (EMAIL ${newDomains.filter((d) => d.domain_type === "EMAIL").length}, WEBSITE ${newDomains.filter((d) => d.domain_type === "WEBSITE").length}), ${newDomains.filter((d) => existingIds.has(d.institution_id)).length} on existing rows`
  );
  console.log(`Popularity raised on ${existingUpdates.length} existing rows`);
  const top = [...newRows, ...existing.map((e) => ({ ...e, popularity: popularityOf(e.id) }))]
    .sort((a, b) => b.popularity - a.popularity)
    .slice(0, 15)
    .map((r) => `${r.name} (${r.popularity})`);
  console.log(`Most popular: ${top.join("; ")}`);

  writeFileSync(join(CACHE_DIR, "plan.json"), JSON.stringify({ newRows, newDomains, existingUpdates }, null, 1));
  console.log(`Plan written to ${join(CACHE_DIR, "plan.json")}`);

  if (!APPLY) {
    console.log("\nDry run only. Re-run with --apply to write.");
    await sql.end();
    return;
  }

  // ---- Write -----------------------------------------------------------------
  console.log("\n6. Writing...");
  let insertedRows = 0;
  for (const batch of chunk(newRows, 500)) {
    const res = await sql`
      insert into institutions ${sql(
        batch,
        "id",
        "aishe_code",
        "name",
        "slug",
        "state",
        "district",
        "website",
        "website_domain",
        "year_of_establishment",
        "country",
        "country_code",
        "source",
        "popularity"
      )}
      on conflict do nothing`;
    insertedRows += res.count;
  }
  console.log(`   institutions inserted: ${insertedRows}`);

  // Only domains whose institution exists (an insert can be skipped on conflict).
  const ids = new Set((await sql<{ id: string }[]>`select id from institutions`).map((r) => r.id));
  const domainRows = newDomains.filter((d) => ids.has(d.institution_id));
  let insertedDomains = 0;
  for (const batch of chunk(domainRows, 1000)) {
    const res = await sql`
      insert into institution_domains ${sql(batch, "id", "institution_id", "domain", "domain_type", "verification_status")}
      on conflict do nothing`;
    insertedDomains += res.count;
  }
  console.log(`   domains inserted: ${insertedDomains}`);

  let updated = 0;
  for (const batch of chunk(existingUpdates, 500)) {
    const values = batch.map((u) => [u.id, u.popularity]);
    const res = await sql`
      update institutions as i set popularity = greatest(i.popularity, v.popularity::int)
      from (values ${sql(values)}) as v(id, popularity)
      where i.id = v.id`;
    updated += res.count;
  }
  console.log(`   popularity updated on existing rows: ${updated}`);

  await sql.end();
  console.log("Done. Run revalidateTag('colleges') or wait 10 minutes for the directory cache.");
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
