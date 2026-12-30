/**
 * Pure helpers behind the post/comment RichText renderer.
 *
 * Posts are plain text with a light markdown flavour: `**bold**`, `- item` /
 * `* item` / `1. item` lists, `# heading` lines, `[label](url)` links and bare
 * URLs. These helpers split that text into blocks and classify links, so the
 * React component only maps blocks to elements and the parsing is unit-tested.
 */

export type RichTextBlock =
  | { type: "paragraph"; text: string }
  | { type: "heading"; text: string }
  | { type: "list"; ordered: boolean; items: string[] };

const BULLET_RE = /^[ \t]*[-*•][ \t]+(.*)$/;
const ORDERED_RE = /^[ \t]*\d{1,3}[.)][ \t]+(.*)$/;
const HEADING_RE = /^[ \t]*#{1,3}[ \t]+(.+)$/;

/**
 * Splits post text into paragraphs, headings and lists. Blank lines end a
 * paragraph; consecutive list lines form one list. Lines inside a paragraph
 * keep their line breaks (the renderer uses pre-wrap for paragraphs).
 */
export function parseRichTextBlocks(text: string): RichTextBlock[] {
  const blocks: RichTextBlock[] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flushParagraph = () => {
    const joined = paragraph.join("\n").trim();
    if (joined) blocks.push({ type: "paragraph", text: joined });
    paragraph = [];
  };
  const flushList = () => {
    if (list && list.items.length > 0) blocks.push({ type: "list", ordered: list.ordered, items: list.items });
    list = null;
  };

  for (const line of lines) {
    const bullet = BULLET_RE.exec(line);
    const ordered = bullet ? null : ORDERED_RE.exec(line);
    const item = bullet ?? ordered;
    if (item && item[1].trim()) {
      flushParagraph();
      const isOrdered = Boolean(ordered);
      if (list && list.ordered !== isOrdered) flushList();
      if (!list) list = { ordered: isOrdered, items: [] };
      list.items.push(item[1].trim());
      continue;
    }

    if (!line.trim()) {
      flushParagraph();
      flushList();
      continue;
    }

    const heading = HEADING_RE.exec(line);
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push({ type: "heading", text: heading[1].trim() });
      continue;
    }

    // An indented line right after a list item continues that item.
    if (list && /^[ \t]{2,}\S/.test(line)) {
      const items: string[] = (list as { items: string[] }).items;
      items[items.length - 1] += ` ${line.trim()}`;
      continue;
    }

    flushList();
    paragraph.push(line);
  }
  flushParagraph();
  flushList();
  return blocks;
}

/** Hosts whose links open inside the app instead of a new tab. */
export const SITE_HOSTS = ["campusloop.space", "www.campusloop.space"];

/**
 * Returns the in-app path ("/play/season?x=1#y") for a same-site link: a
 * relative path or an http(s) URL on a CampusLoop host. Anything else,
 * including protocol-relative "//evil.com" and non-http schemes, gives null.
 */
export function internalPath(href: string, hosts: readonly string[] = SITE_HOSTS): string | null {
  const value = href.trim();
  if (value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\")) return value;
  if (!/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    if (!hosts.includes(url.hostname.toLowerCase())) return null;
    return `${url.pathname || "/"}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

/** True for hrefs a post may link to: http(s) URLs and same-site relative paths. */
export function isSafeHref(href: string): boolean {
  const value = href.trim();
  if (/^https?:\/\/[^\s]+$/i.test(value)) return true;
  return value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\");
}

/**
 * Short, readable label for a bare URL: the path for same-site links
 * ("/play/season"), host + path for others, without protocol or "www.",
 * cut with an ellipsis past `max` characters.
 */
export function linkLabel(href: string, max = 40, hosts: readonly string[] = SITE_HOSTS): string {
  const internal = internalPath(href, hosts);
  let label: string;
  if (internal !== null) {
    label = internal === "/" ? "campusloop.space" : internal;
  } else {
    label = href.replace(/^https?:\/\//i, "").replace(/^www\./i, "");
    label = label.replace(/\/$/, "");
  }
  return label.length > max ? `${label.slice(0, max - 1)}…` : label;
}

/**
 * A bare URL followed by sentence punctuation ("see https://x.com/a.") keeps
 * the punctuation as text. A trailing ")" stays only when the URL holds a "(".
 */
export function splitTrailingPunctuation(url: string): { url: string; trailing: string } {
  let end = url.length;
  while (end > 0) {
    const ch = url[end - 1];
    if (".,;:!?'\"".includes(ch)) {
      end--;
      continue;
    }
    if (ch === ")" && !url.slice(0, end - 1).includes("(")) {
      end--;
      continue;
    }
    break;
  }
  return { url: url.slice(0, end), trailing: url.slice(end) };
}

/**
 * Plain-text version of a post body for JSON-LD and other machine-readable
 * places: keeps line breaks, turns list markers into "• ", and drops the
 * markdown syntax (bold, headings, link brackets) without dropping words.
 */
export function richTextToPlain(text?: string | null): string {
  if (!text) return "";
  const out: string[] = [];
  for (const block of parseRichTextBlocks(text)) {
    if (block.type === "list") {
      block.items.forEach((item, i) => {
        out.push(`${block.ordered ? `${i + 1}.` : "•"} ${stripInlineMarkdown(item)}`);
      });
    } else {
      out.push(stripInlineMarkdown(block.text));
    }
  }
  return out.join("\n").trim();
}

/** Drops inline markdown (bold, images, link brackets) from one line of text. */
export function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, "$1 ($2)")
    .replace(/\*\*([^*\n]+?)\*\*/g, "$1")
    .replace(/__([^_\n]+?)__/g, "$1")
    .replace(/[ \t]+/g, " ")
    .trim();
}
