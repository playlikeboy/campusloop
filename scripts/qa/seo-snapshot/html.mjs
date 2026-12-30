/**
 * Reads from one page what a search engine reads: title, canonical, robots, headings, structured data,
 * links and words. The page is cut into tags and text once, and every fact is taken from that list.
 */

/**
 * @typedef {{ text?: string, tag?: string, closes?: boolean, attributes?: string, raw?: string }} Token
 * A piece of text, or a tag. `raw` is the content of an element in APART.
 */

/** Comments, CDATA marks and declarations have no tag name in the match, so they vanish. */
const TAG = /<!--[\s\S]*?-->|<!\[CDATA\[|\]\]>|<[!?][^>]*>|<(\/?)([a-z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi;
const ATTRIBUTE = /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/g;

/** Their content is code, a title or something no reader sees, so it never counts as text on the page. */
const APART = new Set(["script", "style", "title", "textarea", "noscript", "template", "svg", "select"]);
/** Only these can hold an element of their own kind. */
const NESTED = new Set(["template", "svg"]);
/** Tags that do not end a word: a heading `Cam<b>pus</b>` says "Campus". */
const INLINE = new Set("a abbr b bdi code em i mark s small span strong sub sup time u wbr".split(" "));

const ENTITIES = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ["nbsp", " "],
  ["hellip", "…"],
  ["middot", "·"],
  ["bull", "•"],
  ["ndash", "–"],
  ["mdash", "—"],
  ["lsquo", "‘"],
  ["rsquo", "’"],
  ["ldquo", "“"],
  ["rdquo", "”"],
  ["times", "×"],
  ["rarr", "→"],
  ["copy", "©"],
  ["reg", "®"],
  ["trade", "™"],
  ["euro", "€"],
  ["pound", "£"],
  ["eacute", "é"],
]);
const LAST_CODE_POINT = 0x10ffff;

/** @param {string} text */
export function decodeEntities(text) {
  return text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (whole, hex, decimal, name) => {
    if (name) return ENTITIES.get(name) ?? whole;
    const code = hex ? Number.parseInt(hex, 16) : Number(decimal);
    return code > 0 && code <= LAST_CODE_POINT ? String.fromCodePoint(code) : whole;
  });
}

const squeeze = (text) => text.replace(/\s+/g, " ").trim();
const distinct = (list) => [...new Set(list)];

/** Where the content of an element ends, and where the page goes on after it. */
function findEnd(html, tag, from) {
  const pattern = new RegExp(`<(/?)${tag}(?=[\\s/>])[^>]*>`, "gi");
  pattern.lastIndex = from;
  let depth = 1;
  for (let match = pattern.exec(html); match; match = pattern.exec(html)) {
    if (match[1]) depth -= 1;
    else if (NESTED.has(tag) && !match[0].endsWith("/>")) depth += 1;
    if (depth === 0) return { contentEnd: match.index, next: pattern.lastIndex };
  }
  return { contentEnd: html.length, next: html.length };
}

/**
 * Cuts HTML or XML into text and tags. Text on both sides of a comment stays one text.
 * @param {string} html
 * @returns {Token[]}
 */
export function tokenize(html) {
  const tokens = [];
  const addText = (text) => {
    const last = tokens.at(-1);
    if (last?.text !== undefined) last.text += text;
    else if (text) tokens.push({ text });
  };
  const pattern = new RegExp(TAG);
  let position = 0;
  for (let match = pattern.exec(html); match; match = pattern.exec(html)) {
    addText(html.slice(position, match.index));
    position = pattern.lastIndex;
    if (!match[2]) continue;
    const token = { tag: match[2].toLowerCase(), closes: match[1] === "/", attributes: match[3] };
    const isEmptyDrawing = token.tag === "svg" && token.attributes.endsWith("/");
    if (APART.has(token.tag) && !token.closes && !isEmptyDrawing) {
      const { contentEnd, next } = findEnd(html, token.tag, position);
      token.raw = html.slice(position, contentEnd);
      position = pattern.lastIndex = next;
    }
    tokens.push(token);
  }
  addText(html.slice(position));
  return tokens;
}

/** The decoded value of an attribute, or null. */
function attribute(token, name) {
  for (const [, key, double, single, bare] of token.attributes.matchAll(ATTRIBUTE)) {
    if (key.toLowerCase() === name) return decodeEntities(double ?? single ?? bare ?? "");
  }
  return null;
}

/** The different values of some meta tags, for example every robots rule on the page. */
function metaValues(tokens, ...names) {
  const nameOf = (token) => (attribute(token, "name") ?? attribute(token, "property") ?? "").toLowerCase();
  const wanted = tokens.filter((token) => token.tag === "meta" && names.includes(nameOf(token)));
  return distinct(wanted.map((token) => squeeze(attribute(token, "content") ?? "")).filter(Boolean));
}

function titleOf(tokens) {
  const title = tokens.find((token) => token.tag === "title" && token.raw);
  return title ? squeeze(decodeEntities(title.raw)) || null : null;
}

function canonicalOf(tokens) {
  const isCanonical = (token) => token.tag === "link" && attribute(token, "rel")?.toLowerCase() === "canonical";
  return distinct(tokens.filter(isCanonical).map((token) => attribute(token, "href"))).join(" | ") || null;
}

/** The text of every H1, in order. */
function headingsOf(tokens) {
  const texts = tokens.map((token, start) => {
    if (token.tag !== "h1" || token.closes) return "";
    const end = tokens.findIndex((other, index) => index > start && other.tag === "h1" && other.closes);
    const inside = tokens.slice(start, end < 0 ? undefined : end);
    return squeeze(decodeEntities(inside.map((piece) => piece.text ?? (INLINE.has(piece.tag) ? "" : " ")).join("")));
  });
  return texts.filter(Boolean);
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Every `@type` in a JSON-LD value, at any depth. */
function typesIn(node) {
  if (Array.isArray(node)) return node.flatMap(typesIn);
  if (!node || typeof node !== "object") return [];
  const own = [node["@type"]].flat().filter((type) => typeof type === "string");
  return [...own, ...Object.values(node).flatMap(typesIn)];
}

/** A block that is not valid JSON counts for nothing, as it does for a search engine. */
function jsonLdTypes(tokens) {
  const isJsonLd = (token) => token.tag === "script" && token.raw && attribute(token, "type")?.toLowerCase() === "application/ld+json";
  return distinct(tokens.filter(isJsonLd).flatMap((token) => typesIn(parseJson(token.raw)))).sort();
}

/** How many different addresses of the site this page links to. */
function countInternalLinks(tokens, pageUrl, canonical) {
  const hosts = [pageUrl, canonical ?? pageUrl].map((address) => URL.parse(address, pageUrl)?.host);
  const targets = tokens
    .filter((token) => token.tag === "a" && !token.closes)
    .map((token) => URL.parse(attribute(token, "href") ?? "about:blank", pageUrl))
    .filter((target) => target && /^https?:$/.test(target.protocol) && hosts.includes(target.host));
  return new Set(targets.map((target) => target.pathname + target.search)).size;
}

/**
 * Dots, dashes and other separators do not count as words.
 * @param {string} text
 */
export const countWords = (text) => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

const visibleText = (tokens) => decodeEntities(tokens.map((token) => token.text ?? " ").join(""));

/**
 * Everything the snapshot keeps about the content of a page.
 * @param {string} html
 * @param {string} pageUrl The address the HTML came from
 */
export function readPage(html, pageUrl) {
  const tokens = tokenize(html);
  const firstMeta = (name) => metaValues(tokens, name)[0] ?? null;
  const canonical = canonicalOf(tokens);
  return {
    title: titleOf(tokens),
    description: firstMeta("description"),
    canonical,
    robots: metaValues(tokens, "robots", "googlebot").join(" | ") || null,
    h1: headingsOf(tokens),
    ogTitle: firstMeta("og:title"),
    ogImage: firstMeta("og:image"),
    ogUrl: firstMeta("og:url"),
    jsonLd: jsonLdTypes(tokens),
    links: countInternalLinks(tokens, pageUrl, canonical),
    words: countWords(visibleText(tokens)),
  };
}

/**
 * The facts of a page, or only the number of words when the file is a sitemap, a feed or plain text.
 * @param {string | null} type
 * @param {string} body
 * @param {string} url
 */
export function readContent(type, body, url) {
  if (type === "text/html") return readPage(body, url);
  return { words: countWords(type?.endsWith("xml") ? visibleText(tokenize(body)) : body) };
}
