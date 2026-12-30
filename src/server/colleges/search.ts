import { and, desc, ilike, or, type SQL, sql } from "drizzle-orm";

import { institutions } from "@/server/db/schema";

/**
 * Short forms students type, mapped to the words in official names.
 * "IIT Bombay" must find "Indian Institute of Technology, Mumbai".
 */
const ABBREVIATIONS: Record<string, string[]> = {
  iit: ["indian institute of technology"],
  iits: ["indian institute of technology"],
  nit: ["national institute of technology"],
  nits: ["national institute of technology"],
  iiit: ["indian institute of information technology", "international institute of information technology"],
  iim: ["indian institute of management"],
  iiser: ["indian institute of science education and research"],
  iisc: ["indian institute of science"],
  aiims: ["all india institute of medical sciences"],
  bits: ["birla institute of technology"],
  bit: ["birla institute of technology"],
  du: ["university of delhi", "delhi university"],
  jnu: ["jawaharlal nehru university"],
  bhu: ["banaras hindu university"],
  amu: ["aligarh muslim university"],
  vit: ["vellore institute of technology"],
  nus: ["national university of singapore"],
  ucla: ["university of california, los angeles", "university of california los angeles"],
  lse: ["london school of economics"],
  ucl: ["university college london"],
  mit: ["massachusetts institute of technology"],
  uni: ["university"],
  univ: ["university"],
};

/** Old and new city names, so either spelling finds the college. */
const CITY_ALIASES: Record<string, string[]> = {
  bombay: ["mumbai"],
  mumbai: ["bombay"],
  madras: ["chennai"],
  chennai: ["madras"],
  calcutta: ["kolkata"],
  kolkata: ["calcutta"],
  bangalore: ["bengaluru"],
  bengaluru: ["bangalore"],
  poona: ["pune"],
  pune: ["poona"],
  gurgaon: ["gurugram"],
  gurugram: ["gurgaon"],
  benares: ["banaras", "varanasi"],
  banaras: ["varanasi", "benares"],
  varanasi: ["banaras"],
};

const STOPWORDS = new Set(["of", "the", "and", "&", "at", "in", "for", "de", "la"]);

/** Search words from the box: lowercase, punctuation split, stopwords dropped, max 6. */
export function collegeSearchTokens(q: string): string[] {
  const words = q
    .toLowerCase()
    .split(/[\s,.;:()/\-–]+/)
    .map((w) => w.trim())
    .filter(Boolean);
  const kept = words.filter((w) => !STOPWORDS.has(w));
  return (kept.length > 0 ? kept : words).slice(0, 6);
}

/** Every phrase one token may stand for in a college name, the token itself first. */
export function expandCollegeToken(token: string): string[] {
  return [token, ...(ABBREVIATIONS[token] ?? []), ...(CITY_ALIASES[token] ?? [])];
}

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * WHERE clause and ORDER BY for a college search.
 *
 * Every token must match the name, slug, city, state, country or domain (with
 * abbreviations and old city names expanded). Results sort by match quality:
 *   0  exact name, slug or domain
 *   1  every token starts a word of the name ("oxford" in "University of Oxford")
 *   2  anything else that matched
 * then by popularity (Wikidata sitelinks), with a NIRF boost for Indian colleges.
 */
export function collegeSearch(q: string): { where: SQL | undefined; orderBy: SQL[] } {
  const trimmed = q.trim().toLowerCase();
  const tokens = collegeSearchTokens(trimmed);
  if (!trimmed || tokens.length === 0) return { where: undefined, orderBy: collegePopularityOrder() };

  const tokenConds: SQL[] = [];
  const wordStartConds: SQL[] = [];
  for (const token of tokens) {
    const phrases = expandCollegeToken(token);
    const like = `%${escapeLike(token)}%`;
    const fields = or(
      ...phrases.map((p) => ilike(institutions.name, `%${escapeLike(p)}%`)),
      ilike(institutions.slug, like),
      ilike(institutions.district, like),
      ilike(institutions.state, like),
      ilike(institutions.country, like),
      ilike(institutions.websiteDomain, like)
    );
    if (fields) tokenConds.push(fields);
    const wordStart = phrases.map((p) => `\\m${escapeRegex(p)}`).join("|");
    wordStartConds.push(sql`${institutions.name} ~* ${wordStart}`);
  }

  const slugQ = trimmed.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const tier = sql<number>`case
    when lower(${institutions.name}) = ${trimmed}
      or ${institutions.slug} = ${slugQ}
      or lower(${institutions.websiteDomain}) = ${trimmed} then 0
    when ${and(...wordStartConds)} then 1
    else 2 end`;

  return {
    where: and(...tokenConds),
    orderBy: [sql`${tier} asc`, ...collegePopularityOrder()],
  };
}

/**
 * Popularity score: Wikidata sitelinks plus a boost for NIRF-ranked Indian
 * colleges (rank 1 adds 50, rank 100 adds about 0).
 */
export const collegeRankScore = sql<number>`(${institutions.popularity} + case when ${institutions.nirfRank} is not null then greatest(0, 101 - ${institutions.nirfRank}) / 2 else 0 end)`;

export function collegePopularityOrder(): SQL[] {
  return [sql`${collegeRankScore} desc`, desc(institutions.popularity), sql`${institutions.name} asc`];
}
