/** Reads robots.txt the way Google describes it, for the rules that hold for every crawler. */

/** A pattern where `*` stands for any text, as part of a regular expression. */
export const wildcard = (pattern) => pattern.split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*");

/**
 * The rules of all `User-agent: *` groups. Cloudflare puts a second such group in front of ours.
 * @param {string} text
 * @returns {{ allows: boolean, pattern: string }[]}
 */
export function robotsRules(text) {
  const rules = [];
  let agents = [];
  let isListingAgents = false;
  for (const line of text.split("\n")) {
    const [, field, value] = line.replace(/#.*/, "").match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i) ?? [];
    const name = field?.toLowerCase();
    if (name === "user-agent") {
      agents = isListingAgents ? [...agents, value] : [value];
      isListingAgents = true;
    } else if (name === "allow" || name === "disallow") {
      isListingAgents = false;
      if (value && agents.includes("*")) rules.push({ allows: name === "allow", pattern: value });
    }
  }
  return rules;
}

/**
 * The longest matching rule decides. Allow wins when two are equally long.
 * @param {{ allows: boolean, pattern: string }[]} rules
 * @param {string} path Path and query
 */
export function isBlocked(rules, path) {
  const matching = rules.filter(({ pattern }) => new RegExp(`^${wildcard(pattern).replace(/\\\$$/, "$")}`).test(path));
  const longest = Math.max(0, ...matching.map(({ pattern }) => pattern.length));
  const deciding = matching.filter(({ pattern }) => pattern.length === longest);
  return deciding.length > 0 && !deciding.some(({ allows }) => allows);
}
