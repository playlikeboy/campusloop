import { OFFICIAL_USERNAME } from "@/lib/invite-loop/rules";
import { hasAttachedVideoContent } from "./embeds";
import { cleanPostHtml, removeDuplicateTitleFromBody } from "./html-sanitize";

/** What a post card needs to know to lay out a post. Pure, so the card only renders. */

interface ExternalPostLike {
  contentType?: string | null;
  media?: { mediaType?: string | null }[] | null;
}

export interface DisplayPost {
  title?: string | null;
  body?: string | null;
  externalPost?: ExternalPostLike | null;
  /** True when the card shows the post as an official notice, with its link as a button. */
  isNotice?: boolean;
}

/** Bot accounts post under a pseudonym that starts with a robot or says "bot". */
export function isBotPseudonym(pseudonym?: string | null): boolean {
  return Boolean(pseudonym && (pseudonym.startsWith("\u{1F916}") || pseudonym.toLowerCase().includes("bot")));
}

/** A bot's name without the robot in front. */
export function botName(pseudonym?: string | null): string {
  return pseudonym?.replace(/^[\u{1F916}\s]+/u, "").trim() || "Bot";
}

export type BroadcastPriority = "INFO" | "ANNOUNCEMENT" | "WARNING" | "URGENT";

export interface BroadcastInfo {
  priority: BroadcastPriority;
  /** Title without its `[URGENT NOTICE]` style marker. */
  title: string;
}

export interface PostCta {
  label: string;
  url: string;
}

type NoticeAuthor = { role?: string | null; username?: string | null } | null | undefined;

const BROADCAST_MARKERS: [marker: string, priority: BroadcastPriority][] = [
  ["[URGENT", "URGENT"],
  ["[CAMPUS ALERT]", "WARNING"],
  ["[WARNING]", "WARNING"],
  ["[GENERAL INFO]", "INFO"],
  ["[INFO]", "INFO"],
  ["[OFFICIAL", "ANNOUNCEMENT"],
];

const BROADCAST_PREFIX =
  /^\[(OFFICIAL ANNOUNCEMENT|URGENT NOTICE|CAMPUS ALERT|GENERAL INFO|WARNING|INFO)\]\s*/i;

/**
 * Official notices are normal posts with a marker in the title. Null for everything else, also
 * for a post by a member: anyone can type the marker.
 */
export function getBroadcast(title: string | null | undefined, author: NoticeAuthor): BroadcastInfo | null {
  if (!title || !author) return null;
  if (author.role !== "ADMIN" && author.username !== OFFICIAL_USERNAME) return null;
  const match = BROADCAST_MARKERS.find(([marker]) => title.includes(marker));
  if (!match) return null;
  return { priority: match[1], title: title.replace(BROADCAST_PREFIX, "").trim() };
}

/** Every distinct hashtag in the body, in order, without the `#`. */
export function getHashtags(body?: string | null): string[] {
  const tags = Array.from((body || "").matchAll(/#([\w-]+)/g), (match) => match[1]);
  return [...new Set(tags)];
}

/** The `👉 [Label](url)` line an official notice can end with. */
export function getPostCta(body?: string | null): PostCta | null {
  const match = body?.match(/👉\s*\[(.*?)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)/i);
  return match ? { label: match[1].trim(), url: match[2].trim() } : null;
}

function hasExternalVideo(post: DisplayPost): boolean {
  return (
    post.externalPost?.contentType === "VIDEO" ||
    Boolean(post.externalPost?.media?.some((m) => m.mediaType === "VIDEO"))
  );
}

function hasExternalGallery(post: DisplayPost): boolean {
  return post.externalPost?.contentType === "GALLERY" || (post.externalPost?.media?.length ?? 0) > 1;
}

export function hasPostVideo(post: DisplayPost): boolean {
  return hasExternalVideo(post) || hasAttachedVideoContent(post.body) || hasAttachedVideoContent(post.title);
}

const MARKDOWN_MEDIA = /!\[.*?\]\((?:https?:\/\/[^\s)]+|\/api\/files\/r2\/[^\s)]+)\)/gi;

/**
 * The body as the card shows it: no repeated title, no media the card already
 * renders by itself, no repeated image, and no trailing hashtag block (those
 * are chips under the text).
 */
export function getDisplayContent(post: DisplayPost): string {
  let text = cleanPostHtml(post.body || "");
  if (post.title) text = removeDuplicateTitleFromBody(text, post.title);

  if (hasExternalVideo(post)) {
    text = text
      .replace(MARKDOWN_MEDIA, "")
      .replace(/https?:\/\/v\.redd\.it\/[^\s]+/gi, "")
      .replace(/https?:\/\/[^\s]+\.(?:mp4|webm|mov|m3u8)[^\s]*/gi, "")
      .trim();
  }
  if (hasExternalGallery(post)) text = text.replace(MARKDOWN_MEDIA, "").trim();

  const seen = new Set<string>();
  text = text.replace(/!\[(.*?)\]\(([^)\s]+)\)/gi, (match, _alt, url) => {
    if (seen.has(url)) return "";
    seen.add(url);
    return match;
  });

  text = text.replace(/(?:\n|\s)+(#[\w-]+(?:\s+#[\w-]+)*)\s*$/g, "").trim();

  if (post.isNotice) {
    text = text.replace(/👉\s*\[(.*?)\]\((?:https?:\/\/[^\s)]+|\/[^\s)]+)\)/gi, "").trim();
  }
  return text.trim();
}

const LOUD_MAX_CHARS = 90;
const LOUD_MAX_LINES = 3;

/**
 * Short posts are set larger, so a one-line thought does not look like the
 * first line of a long one. Titles, links, images and lists keep reading size.
 */
export function getPostScale(content: string, title?: string | null): "loud" | "reading" {
  if (title || !content || content.length > LOUD_MAX_CHARS) return "reading";
  if (content.split("\n").length > LOUD_MAX_LINES) return "reading";
  if (/https?:\/\/|www\.|!\[|\]\(|^\s*(?:[-*>#]|\d+\.)\s|```/m.test(content)) return "reading";
  return "loud";
}
