/** Finds what got worse between two snapshots, and what only changed. */
import { wildcard } from "./robots.mjs";

/**
 * @typedef {object} Page One address in a snapshot. The facts belong to the last page of a redirect.
 * @property {string} url Path and query
 * @property {string | null} sitemap The sitemap that lists it
 * @property {string} [error] Why there is nothing else: the site gave no answer
 * @property {number} status The first answer
 * @property {{ status: number, to: string }[]} hops Every step of a redirect
 * @property {number} endStatus The last answer
 * @property {string | null} type
 * @property {boolean} blocked robots.txt keeps crawlers away from it or from where it leads
 * @property {string | null} xRobots
 * @property {string | null} [title]
 * @property {string | null} [description]
 * @property {string | null} [canonical]
 * @property {string | null} [robots]
 * @property {string[]} [h1]
 * @property {string[]} [jsonLd]
 * @property {number} [links] How many addresses of the site it links to
 * @property {number} words
 *
 * @typedef {{ base: string, takenAt: string, pages: Page[] }} Snapshot
 * @typedef {{ url: string, check: string, what: string }} Problem
 * @typedef {{ url: string, field: string, was: string, now: string }} Change
 * @typedef {{ url: string, reason: string, what?: string }} Expected
 */

/** Words and links may shrink by this part before it is worth a line. */
const MAX_LOSS = 0.4;
/** With more pages missing than this, a snapshot cannot vouch for a release. */
export const MAX_UNKNOWN = 0.05;

const isPermanent = ({ status }) => status === 301 || status === 308;

/** 2: answers 200, or moved for good to a page that does. 1: only a temporary redirect leads to a page. 0: no page. */
export function standing({ hops, endStatus }) {
  if (endStatus !== 200) return 0;
  return hops.every(isPermanent) ? 2 : 1;
}

export const describeStatus = ({ hops, endStatus }) => [...hops.map(({ status, to }) => `${status} to ${to}`), endStatus].join(", ");

/** What robots.txt, the robots tag and the X-Robots-Tag header say together. */
function searchState({ robots, xRobots, blocked }) {
  const rules = `${robots ?? ""},${xRobots ?? ""}`.toLowerCase().split(/[,|]/);
  const isNoindex = rules.some((rule) => ["noindex", "none"].includes(rule.replace(/^\s*(?:googlebot|\*)\s*:/, "").trim()));
  if (isNoindex) return "noindex";
  return blocked ? "blocked by robots.txt" : "indexable";
}

const normalAddress = (address) => URL.parse(address)?.href ?? address;
const pathOf = (address) => URL.parse(address, "https://any.host")?.pathname;
const isMuchLess = (after, before) => after < before * (1 - MAX_LOSS);

function compareCanonical(before, after) {
  if (!before.canonical) return [];
  if (!after.canonical) return [`gone, was ${before.canonical}`];
  const newHome = after.hops.at(-1)?.to;
  if (newHome) return pathOf(newHome) === pathOf(after.canonical) ? [] : [`${after.canonical}, but the page moved to ${newHome}`];
  return normalAddress(before.canonical) === normalAddress(after.canonical) ? [] : [`${before.canonical}, now ${after.canonical}`];
}

function compareStatus(before, after) {
  if (standing(after) >= standing(before)) return [];
  const hint = before.sitemap && !after.sitemap ? ", and no sitemap lists it any more" : "";
  return [`${describeStatus(before)}, now ${describeStatus(after)}${hint}`];
}

/** For a page that answered 200 before and still leads to a page. Each check lists what got worse. */
const PAGE_CHECKS = {
  type: (before, after) => (before.type === after.type ? [] : [`${before.type}, now ${after.type}`]),
  robots(before, after) {
    const [was, is] = [searchState(before), searchState(after)];
    return (was === "indexable") === (is === "indexable") ? [] : [`${was}, now ${is}`];
  },
  title: (before, after) => (before.title && !after.title ? [`gone, was "${before.title}"`] : []),
  canonical: compareCanonical,
  h1: (before, after) => (before.h1?.length && !after.h1?.length ? [`gone, was "${before.h1.join(" / ")}"`] : []),
  "json-ld": (before, after) => (before.jsonLd ?? []).filter((type) => !after.jsonLd?.includes(type)).map((type) => `${type} gone`),
  words: (before, after) => (isMuchLess(after.words, before.words) ? [`${before.words}, now ${after.words}`] : []),
};

/** @returns {Problem[]} */
function runChecks(checks, pairs) {
  const run = ([check, find]) =>
    pairs.flatMap(({ was, is }) => find(was, is).map((what) => ({ url: was.url, check, what: `${check}: ${what}` })));
  return Object.entries(checks).flatMap(run);
}

const SHARE_TAGS = { ogTitle: "og:title", ogImage: "og:image", ogUrl: "og:url" };
const listOnce = (texts) => [...new Set(texts)].join(" / ");

/** New wording and lost extras: the value before and the value now. A person decides whether they are fine. */
const PAGE_CHANGES = {
  title: (before, after) => [before.title, after.title],
  description: (before, after) => [before.description, after.description],
  h1: (before, after) => [listOnce(before.h1), listOnce(after.h1)],
  "share tags": (before, after) => [listOnce(Object.keys(SHARE_TAGS).filter((tag) => before[tag] && !after[tag]).map((tag) => SHARE_TAGS[tag])), ""],
  "internal links": (before, after) => [before.links, isMuchLess(after.links, before.links) ? after.links : before.links],
};

const lastAddress = ({ url, hops }) => hops.at(-1)?.to ?? url;
const withoutSpaces = (text) => text.replace(/\s/g, "");

/** @returns {Change[]} */
function listChanges(fields, pairs) {
  const list = ([field, read]) =>
    pairs.flatMap(({ was: before, is: after }) => {
      const [was, now] = read(before, after).map((value) => String(value || "(none)"));
      return withoutSpaces(was) === withoutSpaces(now) ? [] : [{ url: before.url, field, was, now }];
    });
  return Object.entries(fields).flatMap(list);
}

/**
 * Reads the list of expected changes: `[{ "url": "/docs/*", "what": "words*", "reason": "Merged into the guide" }]`.
 * A star stands for any text. `what` is optional and is matched against the line the report prints.
 * @param {string} json
 * @returns {Expected[]}
 */
export function readAllowList(json) {
  const list = JSON.parse(json);
  const isRule = (rule) => typeof rule?.url === "string" && typeof rule.reason === "string" && ["string", "undefined"].includes(typeof rule.what);
  if (!Array.isArray(list) || !list.every(isRule)) {
    throw new Error('The allow list is a JSON array of { "url": "/docs/*", "reason": "why this is expected" }. "what" is optional text.');
  }
  return list;
}

const matches = (pattern, text) => new RegExp(`^${wildcard(pattern)}$`).test(text);
const isExpected = (rule, problem) => matches(rule.url, problem.url) && matches(rule.what ?? "*", problem.what);

/** Why two readings of one address say nothing about it, or undefined when they do. */
const whyUnknown = ({ was, is }) => was.error ?? (is ? is.error : "not in the second snapshot");

/**
 * @param {Snapshot} before
 * @param {Snapshot} after
 * @param {Expected[]} [allowList]
 */
export function compareSnapshots(before, after, allowList = []) {
  const later = new Map(after.pages.map((page) => [page.url, page]));
  const pairs = before.pages.map((was) => ({ was, is: later.get(was.url) }));
  const unknown = pairs.filter(whyUnknown).map((pair) => ({ url: pair.was.url, why: whyUnknown(pair) }));
  const known = pairs.filter((pair) => !whyUnknown(pair));

  const reachable = known.filter(({ was, is }) => standing(is) > 0 && standing(is) >= standing(was));
  const samePages = reachable.filter(({ was }) => was.status === 200);

  const found = [...runChecks({ status: compareStatus }, known), ...runChecks(PAGE_CHECKS, samePages)];
  const isProblem = ({ url, field }) => found.some((problem) => problem.url === url && problem.check === field);
  const address = (before, after) => [lastAddress(before), lastAddress(after)];
  const changes = [...listChanges({ address }, reachable), ...listChanges(PAGE_CHANGES, samePages)];
  const ruleFor = (problem) => allowList.find((rule) => isExpected(rule, problem));
  return {
    compared: known.length,
    unknown,
    isIncomplete: unknown.length > pairs.length * MAX_UNKNOWN,
    problems: found.filter((problem) => !ruleFor(problem)),
    allowed: found.filter(ruleFor).map((problem) => ({ ...problem, reason: ruleFor(problem).reason })),
    unusedRules: allowList.filter((rule) => !found.some((problem) => isExpected(rule, problem))),
    changes: changes.filter((change) => !isProblem(change)),
  };
}
