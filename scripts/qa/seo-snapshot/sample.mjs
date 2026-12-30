/** Chooses which pages of the sitemaps to look at, in a way that gives the same pages next time. */
import { createHash } from "node:crypto";
import { decodeEntities } from "./html.mjs";

/** A kind of page with at most this many addresses is taken whole. */
const SMALL_GROUP = 60;
/** With fewer than this for each large kind, the small kinds give way too. */
const FAIR_SHARE = 20;

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * The addresses in a sitemap or a sitemap index, as path and query.
 * @param {string} xml
 */
export function parseLocs(xml) {
  const addresses = [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map(([, address]) => URL.parse(decodeEntities(address)));
  return addresses.filter(Boolean).map((address) => address.pathname + address.search);
}

// The kind of page an address is, with stars for the parts that differ: /post/*/comment/*, /college/*, /colleges?*
/** @param {string} path */
export function routeShape(path) {
  const [pathname, query] = path.split("?");
  const parts = pathname.slice(1).split("/");
  const isName = (part, index) => UUID.test(part) || (index > 0 && index === parts.length - 1);
  return `/${parts.map((part, index) => (isName(part, index) ? "*" : part)).join("/")}${query === undefined ? "" : "?*"}`;
}

const sum = (numbers) => numbers.reduce((total, number) => total + number, 0);

/** How many pages each group gives, so that all together stay within the limit where that is possible. */
function shareOut(sizes, limit) {
  const small = sizes.filter((size) => size <= SMALL_GROUP);
  const share = Math.floor((limit - sum(small)) / (sizes.length - small.length));
  if (share >= FAIR_SHARE) return sizes.map((size) => (size <= SMALL_GROUP ? size : Math.min(size, share)));

  const takeUpTo = (most) => sizes.map((size) => Math.min(size, most));
  let most = 1;
  while (most < Math.max(...sizes) && sum(takeUpTo(most + 1)) <= limit) most += 1;
  return takeUpTo(most);
}

/** The paths with the lowest hash. A page that is added or removed moves at most one other page. */
function pickSteadily(paths, count) {
  const ranked = paths.map((path) => ({ path, rank: createHash("sha1").update(path).digest("hex") }));
  return ranked.sort((a, b) => (a.rank < b.rank ? -1 : 1)).slice(0, count).map(({ path }) => path);
}

/** @typedef {{ name: string, paths: string[] }} Sitemap */

/**
 * The sitemap of every address. One that is in two sitemaps belongs to the first.
 * @param {Sitemap[]} sitemaps
 * @returns {Map<string, string>}
 */
export function listedIn(sitemaps) {
  const names = new Map();
  for (const { name, paths } of sitemaps) {
    for (const path of paths) if (!names.has(path)) names.set(path, name);
  }
  return names;
}

/**
 * Small kinds of pages whole, large ones by an equal share.
 * @param {Sitemap[]} sitemaps
 * @param {number} limit
 * @returns {string[]}
 */
export function pickPages(sitemaps, limit) {
  const sitemapOf = listedIn(sitemaps);
  const groups = [...Map.groupBy(sitemapOf.keys(), (path) => `${sitemapOf.get(path)} ${routeShape(path)}`).values()];
  const counts = shareOut(groups.map((group) => group.length), limit);
  return groups.flatMap((group, index) => pickSteadily(group, counts[index]));
}
