/** Turns a comparison into a short text: pages of one kind stand together, with a few examples each. */
import { describeStatus, standing } from "./compare.mjs";
import { routeShape } from "./sample.mjs";

/** @typedef {import("./compare.mjs").Snapshot} Snapshot */

const PROBLEMS_SHOWN = 5;
const CHANGES_SHOWN = 2;
const BROKEN_SHOWN = 30;

const countPages = (items) => new Set(items.map(({ url }) => url)).size;
const cut = (text) => (text.length > 160 ? `${text.slice(0, 160)}…` : text);

/**
 * One block per topic and kind of page: its size, some of the pages, and how many more there are.
 * @param {{ url: string }[]} items
 * @param {(item: object) => string} topicOf
 * @param {number} shown
 * @param {(url: string, items: object[]) => string[]} describePage
 */
function formatGroups(items, topicOf, shown, describePage) {
  const groups = Map.groupBy(items, (item) => `${topicOf(item)} ${routeShape(item.url)}`);
  return [...groups.values()].flatMap((group) => {
    const pages = [...Map.groupBy(group, ({ url }) => url)];
    const more = pages.length - shown;
    return [
      `  ${topicOf(group[0])}: ${pages.length} x ${routeShape(group[0].url)}`,
      ...pages.slice(0, shown).flatMap(([url, found]) => describePage(url, found).map((line) => `    ${line}`)),
      ...(more > 0 ? [`    and ${more} more`] : []),
    ];
  });
}

const section = (heading, lines) => (lines.length > 0 ? ["", heading, ...lines] : []);
const describeProblem = (url, found) => [`${url}: ${found.map(({ check, what }) => cut(what.slice(check.length + 2))).join("; ")}`];
const describeExpected = (url, found) => [`${url}: ${found.map(({ what }) => cut(what)).join("; ")}`];
const describeChange = (url, [{ was, now }]) => [url, `  was ${cut(was)}`, `  now ${cut(now)}`];

/**
 * @param {Snapshot} before
 * @param {Snapshot} after
 * @param {ReturnType<import("./compare.mjs").compareSnapshots>} result
 */
export function formatReport(before, after, result) {
  const { compared, unknown, isIncomplete, problems, allowed, unusedRules, changes } = result;
  const line = (name, { base, takenAt, pages }) => `${name} ${base}, ${takenAt.slice(0, 16).replace("T", " ")} UTC, ${pages.length} pages`;
  const unknownHeading = `Not compared: ${unknown.length}${isIncomplete ? ". That is too many: take the second snapshot again, with --urls <first snapshot>" : ""}`;
  return [
    line("Before", before),
    line("After ", after),
    ...section("Worse", formatGroups(problems, ({ check }) => check, PROBLEMS_SHOWN, describeProblem)),
    ...section("Expected", formatGroups(allowed, ({ reason }) => reason, 1, describeExpected)),
    ...section("Expected, but it did not happen", unusedRules.map(({ url, reason }) => `  ${url}: ${reason}`)),
    ...section("Changed, please read", formatGroups(changes, ({ field }) => field, CHANGES_SHOWN, describeChange)),
    ...section(unknownHeading, unknown.slice(0, PROBLEMS_SHOWN).map(({ url, why }) => `  ${url}: ${why}`)),
    "",
    `${compared} pages compared, ${countPages(problems)} got worse, ${countPages(changes)} changed.`,
  ].join("\n");
}

/**
 * How a new snapshot turned out, with every address that leads to no page today.
 * @param {Snapshot} snapshot
 * @param {number} seconds
 */
export function formatSummary({ base, pages }, seconds) {
  const broken = pages.filter((page) => page.error || standing(page) === 0);
  const redirects = pages.filter((page) => !broken.includes(page) && page.hops.length > 0);
  const fine = pages.length - broken.length - redirects.length;
  return [
    `${pages.length} pages of ${base} in ${seconds} s: ${fine} answer 200, ${redirects.length} redirect to a page that does, ${broken.length} lead nowhere.`,
    ...broken.slice(0, BROKEN_SHOWN).map((page) => `  ${page.url}: ${page.error ?? describeStatus(page)}`),
    ...(broken.length > BROKEN_SHOWN ? [`  and ${broken.length - BROKEN_SHOWN} more`] : []),
  ].join("\n");
}
