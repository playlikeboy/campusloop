/**
 * Saves what search engines read on about 500 public pages, and compares two such snapshots.
 *
 *   node scripts/qa/seo-snapshot.mjs take --base https://campusloop.space --out before.json
 *   (release)
 *   node scripts/qa/seo-snapshot.mjs take --base https://campusloop.space --out after.json --urls before.json
 *   node scripts/qa/seo-snapshot.mjs compare before.json after.json --allow expected.json
 *
 * take:    --urls         the pages of an earlier snapshot instead of a fresh sample. Use it after a release:
 *                         otherwise a page that fell out of the sitemaps goes unnoticed
 *          --limit        how many pages at most, 500 by default
 *          --concurrency  how many connections, 6 by default to be gentle to the site
 * compare: --allow        expected changes: [{ "url": "/docs/*", "what": "words*", "reason": "Merged into the guide" }]
 *
 * Exit code 1 when a page got worse or more than 5 percent of the pages gave no answer, 2 when the run itself failed.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { compareSnapshots, MAX_UNKNOWN, readAllowList } from "./seo-snapshot/compare.mjs";
import { createReader } from "./seo-snapshot/fetch.mjs";
import { readContent } from "./seo-snapshot/html.mjs";
import { EXTRA_PAGES, OLD_ADDRESSES } from "./seo-snapshot/pages.mjs";
import { formatReport, formatSummary } from "./seo-snapshot/report.mjs";
import { isBlocked, robotsRules } from "./seo-snapshot/robots.mjs";
import { listedIn, parseLocs, pickPages } from "./seo-snapshot/sample.mjs";

const USAGE = `Usage:
  node scripts/qa/seo-snapshot.mjs take --base <url> --out <file.json> [--urls <earlier.json>] [--limit <n>] [--concurrency <n>]
  node scripts/qa/seo-snapshot.mjs compare <before.json> <after.json> [--allow <expected.json>]`;

/** @returns {import("./seo-snapshot/compare.mjs").Snapshot} */
function readSnapshot(file) {
  const snapshot = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(snapshot?.pages)) throw new Error(`${file} is not a snapshot.`);
  return snapshot;
}

/** Works through a list with a fixed number of hands. The results keep the order of the list. */
async function inParallel(items, hands, work) {
  const results = [];
  const queue = items.entries();
  const run = async () => {
    for (const [index, item] of queue) results[index] = await work(item, index);
  };
  await Promise.all(Array.from({ length: hands }, run));
  return results;
}

/** A file of the site that the run needs. An error page counts as empty here and shows up as a broken page later. */
async function download(reader, path) {
  const { answer } = await reader.visit(path).catch((error) => {
    throw new Error(`${path}: ${error.message}. Nothing was saved, try again.`, { cause: error });
  });
  return answer.status === 200 ? answer.body : "";
}

/** Every sitemap with its addresses. */
async function readSitemaps(reader, concurrency) {
  const index = await download(reader, "/sitemap.xml");
  if (!index.includes("<sitemapindex")) return [{ name: "/sitemap.xml", paths: parseLocs(index) }];
  return inParallel(parseLocs(index), concurrency, async (name) => ({ name, paths: parseLocs(await download(reader, name)) }));
}

/** The fixed addresses and the sitemaps themselves first, then the sample. */
function choosePages(sitemaps, limit) {
  const fixed = new Set([...EXTRA_PAGES, ...sitemaps.map(({ name }) => name), ...OLD_ADDRESSES]);
  const listed = sitemaps.map(({ name, paths }) => ({ name, paths: paths.filter((path) => !fixed.has(path)) }));
  if (listed.every(({ paths }) => paths.length === 0)) throw new Error("The sitemaps list no pages, so there is nothing to choose from.");
  return [...fixed, ...pickPages(listed, limit - fixed.size)].slice(0, limit);
}

/** What the snapshot keeps about one address. */
function toFacts(path, { hops, url, answer }, rules) {
  const type = answer.headers["content-type"]?.split(";")[0].trim() ?? null;
  return {
    status: hops[0]?.status ?? answer.status,
    hops,
    endStatus: answer.status,
    type,
    blocked: [path, ...hops.map(({ to }) => to)].some((address) => isBlocked(rules, address)),
    xRobots: answer.headers["x-robots-tag"] ?? null,
    kb: Math.round(Buffer.byteLength(answer.body) / 1024),
    ...readContent(type, answer.body, url.href),
  };
}

/**
 * Reads all pages. The few without an answer are asked again at the end, when a bad moment of the network is over.
 * When many give no answer the site or the line is down, and the rest is not asked at all.
 */
async function readPages(reader, paths, concurrency, rules) {
  const most = Math.max(concurrency, paths.length * MAX_UNKNOWN);
  let unanswered = 0;
  const read = async (path) => {
    if (unanswered > most) return { error: "not asked, too many pages before it gave no answer" };
    try {
      return toFacts(path, await reader.visit(path), rules);
    } catch (error) {
      unanswered += 1;
      return { error: error.message };
    }
  };
  const facts = await inParallel(paths, concurrency, read);
  if (unanswered === 0 || unanswered > most) return facts;
  unanswered = 0;
  return inParallel(facts, concurrency, (page, index) => (page.error ? read(paths[index]) : page));
}

async function take({ base, out, urls, limit, concurrency }) {
  const started = new Date();
  const reader = createReader({ base, concurrency });
  const rules = robotsRules(await download(reader, "/robots.txt"));
  const sitemaps = await readSitemaps(reader, concurrency);
  const paths = urls ? readSnapshot(urls).pages.map(({ url }) => url) : choosePages(sitemaps, limit);
  const facts = await readPages(reader, paths, concurrency, rules);
  reader.close();

  const sitemapOf = listedIn(sitemaps);
  const pages = paths.map((url, index) => ({ url, sitemap: sitemapOf.get(url) ?? null, ...facts[index] }));
  const snapshot = { base, takenAt: started.toISOString(), pages };
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(snapshot, null, 2)}\n`);
  console.info(`${formatSummary(snapshot, Math.round((Date.now() - started.getTime()) / 1000))}\nSaved as ${out}`);
  const isIncomplete = pages.filter((page) => page.error).length > pages.length * MAX_UNKNOWN;
  if (isIncomplete) console.error("Too many pages gave no answer. Take the snapshot again before you rely on it.");
  return isIncomplete ? 1 : 0;
}

function compare([beforeFile, afterFile], allowFile) {
  const [before, after] = [readSnapshot(beforeFile), readSnapshot(afterFile)];
  const result = compareSnapshots(before, after, allowFile ? readAllowList(readFileSync(allowFile, "utf8")) : []);
  console.info(formatReport(before, after, result));
  return result.problems.length > 0 || result.isIncomplete ? 1 : 0;
}

function toCount(name, value) {
  const count = Number(value);
  if (!Number.isInteger(count) || count < 1) throw new Error(`--${name} takes a whole number from 1 up.`);
  return count;
}

async function main(args) {
  const text = { type: "string" };
  const options = { base: text, out: text, urls: text, allow: text, limit: { ...text, default: "500" }, concurrency: { ...text, default: "6" } };
  const { values, positionals } = parseArgs({ args, options, allowPositionals: true });
  const [command, ...files] = positionals;
  if (command === "compare" && files.length === 2) return compare(files, values.allow);
  if (command !== "take" || files.length > 0 || !values.base || !values.out) throw new Error(USAGE);
  return take({
    ...values,
    base: new URL(values.base).origin,
    limit: toCount("limit", values.limit),
    concurrency: toCount("concurrency", values.concurrency),
  });
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
