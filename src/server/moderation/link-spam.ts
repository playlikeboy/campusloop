/**
 * Link spam rules for unverified members. Pure: no database, no request, so
 * every rule is unit-tested (link-spam.test.ts). The server half, which loads a
 * member's recent posts and comments, is src/server/moderation/member-spam.ts.
 *
 * Why it exists: one account published 101 posts in six weeks, each with a link
 * to the same software seller on a free page host. No student had posted more
 * than four links. The rules look at links and at how often they come, because
 * the text of that spam reads like an ordinary post.
 */

import { cleanPostHtml } from "@/lib/content/html-sanitize";

/** Links to these are never counted: our own pages, uploads, embedded media and addresses used in code examples. */
const MEDIA_HOSTS = [
  "campusloop.space",
  "localhost",
  "127.0.0.1",
  "example.com",
  "ibb.co",
  "giphy.com",
  "tenor.com",
  "unsplash.com",
  "redd.it",
  "imgur.com",
];

/** Sites students share every day. Allowed, up to KNOWN_LINKS_PER_WEEK. */
const KNOWN_HOSTS = [
  "youtube.com",
  "youtu.be",
  "instagram.com",
  "linkedin.com",
  "github.com",
  "github.io",
  "x.com",
  "twitter.com",
  "reddit.com",
  "9gag.com",
  "spotify.com",
  "soundcloud.com",
  "music.apple.com",
  "vimeo.com",
  "loom.com",
  "codepen.io",
  "docs.google.com",
  "drive.google.com",
  "forms.gle",
  "meet.google.com",
  "wikipedia.org",
  "stackoverflow.com",
  "leetcode.com",
  "geeksforgeeks.org",
  "kaggle.com",
  "producthunt.com",
];

/** University and government domains: nitrkl.ac.in, mit.edu, ox.ac.uk, swayam.gov.in. */
const PUBLIC_BODY = /(?:^|\.)(?:edu|gov)(?:\.[a-z]{2})?$|\.(?:ac|edu|gov)\.[a-z]{2}$|\.(?:nic|res)\.in$/;

/**
 * Pages anyone can publish without an account, bookmark farms, and shorteners
 * that hide where a link goes. Always checked by a person first.
 */
const FLAGGED_HOSTS = [
  "telegra.ph",
  "justpaste.it",
  "rentry.co",
  "page4.com",
  "pearltrees.com",
  "diigo.com",
  "penzu.com",
  "mystrikingly.com",
  "livejournal.com",
  "bit.ly",
  "tinyurl.com",
  "cutt.ly",
  "t.ly",
  "rebrand.ly",
  "shorturl.at",
  "is.gd",
  "ow.ly",
];

/** Wording found in scam posts and rarely anywhere else. A match waits for review; it is never blocked. */
export const SCAM_PHRASES: readonly RegExp[] = [
  /\bearn\s+(?:money|(?:rs\.?|₹|\$)\s?\d[\d,]*|daily|from home)\b/i,
  /\b(?:crypto|bitcoin|btc|usdt|forex)\b[\s\S]{0,40}\b(?:profits?|signals?|guaranteed|returns)\b/i,
  /\bguaranteed\s+(?:profits?|returns?|income)\b/i,
  /\b(?:dm|message|inbox|whatsapp)\s+me\s+(?:for|to)\s+(?:earn|profit|invest)/i,
  /\b(?:work\s+from\s+home|part[\s-]?time\s+job)\b[\s\S]{0,80}\b(?:per\s+day|daily|whatsapp|telegram)\b/i,
  /\b(?:online\s+casino|satta\s+(?:matka|king|bazaa?r|result|number)|matka\s+(?:king|result|number|guessing)|betting\s+(?:id|app|site)|teen\s?patti\s+(?:app|online|cash|real|download|bonus))\b/i,
  /\b(?:instant|personal)\s+loans?\b[\s\S]{0,60}\b(?:apply|approval|whatsapp|call)\b/i,
  /\b(?:call\s+girls?|escort\s+services?)\b/i,
  /\bbuy\s+(?:(?:instagram|youtube|telegram|real)\s+)*(?:followers|subscribers)\b/i,
  /\b(?:seo|backlinks?|guest\s+post(?:ing)?)\s+(?:services?|packages?)\b/i,
];

/** Posts and comments with a link to a site we don't know, per member per week. */
export const OTHER_LINKS_PER_WEEK = 2;
/** The same for any link, known sites included. */
export const KNOWN_LINKS_PER_WEEK = 6;
/** Posts that can wait for review at once. After that the member has to wait. */
export const MAX_WAITING_POSTS = 5;
/** Posts a moderator hid in the last 30 days before everything new is checked. */
export const HIDDEN_BEFORE_HOLD = 2;

const WEEK_MS = 7 * 86_400_000;
/** Web addresses, also ones a browser repairs ("https:/site.com") and Markdown targets without a scheme ("](//site.com"). */
const URL_RE = /(?:https?:[\\/]+|(?<=\](?:\(|:)\s{0,3}<?)\/\/|www\.)[^\s<>"')\]]+/gi;

export interface LinkSummary {
  /** Hosts nobody vouches for. */
  other: string[];
  /** Everyday sites from KNOWN_HOSTS and public bodies. */
  known: string[];
  /** Hosts from FLAGGED_HOSTS. */
  flagged: string[];
}

function matchesHost(host: string, list: readonly string[]): boolean {
  return list.some((entry) => host === entry || host.endsWith(`.${entry}`));
}

function hostOf(raw: string): string | null {
  try {
    const url = new URL(/^https?:/i.test(raw) ? raw : `https://${raw.replace(/^\/+/, "")}`);
    return url.hostname.toLowerCase().replace(/^www\./, "").replace(/\.$/, "") || null;
  } catch {
    return null;
  }
}

/**
 * The text as typed, then as readers see it. RichText decodes HTML entities and
 * drops tags, so "https&#x3A;//site.com" only becomes a link on the page.
 */
function asTypedAndShown(text: string): string {
  return `${text}\n${cleanPostHtml(text)}`;
}

/** Sorts every link in a text by how much we know about its site. */
export function summarizeLinks(text: string): LinkSummary {
  const hosts = (asTypedAndShown(text).match(URL_RE) ?? [])
    .map(hostOf)
    .filter((host): host is string => host !== null && !matchesHost(host, MEDIA_HOSTS));
  const unique = Array.from(new Set(hosts));
  const flagged = unique.filter((host) => matchesHost(host, FLAGGED_HOSTS));
  const known = unique.filter((host) => matchesHost(host, KNOWN_HOSTS) || PUBLIC_BODY.test(host));
  const other = unique.filter((host) => !flagged.includes(host) && !known.includes(host));
  return { other, known, flagged };
}

export function hasScamPhrase(text: string): boolean {
  const both = asTypedAndShown(text);
  return SCAM_PHRASES.some((phrase) => phrase.test(both));
}

/** True when a text needs the full check: it has an outside link or scam wording. */
export function needsSpamCheck(text: string): boolean {
  const { other, known, flagged } = summarizeLinks(text);
  return other.length + known.length + flagged.length > 0 || hasScamPhrase(text);
}

/**
 * For places with no review queue (article comments, course questions): is this
 * text something an unverified member may not publish there? Everyday sites are fine.
 */
export function isUnreviewableSpam(text: string): boolean {
  const { other, flagged } = summarizeLinks(text);
  return other.length > 0 || flagged.length > 0 || hasScamPhrase(text);
}

export interface RecentContent {
  kind: "post" | "comment";
  text: string;
  status: string;
  createdAt: Date;
}

export type SpamReason = "scam_wording" | "flagged_site" | "hidden_before" | "too_many_links";

export type SpamVerdict =
  | { action: "allow" }
  | { action: "hold"; reason: SpamReason }
  | { action: "refuse"; message: string };

/** What a moderator reads next to a held post. */
export const SPAM_REASON_LABEL: Record<SpamReason, string> = {
  scam_wording: "scam wording",
  flagged_site: "link to a free page host or a short link",
  hidden_before: "earlier posts were hidden by a moderator",
  too_many_links: "too many links this week",
};

/** Risk score stored on a held post, so the review queue sorts it above clean first posts. */
export const SPAM_RISK_SCORE = 60;

/**
 * Decides on a new post or comment from an unverified member. `recent` is the
 * member's own content from the last 30 days, in any status: a post marked
 * deleted still uses up its link allowance.
 */
export function judgeMemberContent(
  text: string,
  recent: readonly RecentContent[],
  now: Date = new Date()
): SpamVerdict {
  const waiting = recent.filter((item) => item.kind === "post" && item.status === "PENDING_REVIEW").length;
  if (waiting >= MAX_WAITING_POSTS) {
    return {
      action: "refuse",
      message: `You have ${waiting} posts waiting for a moderator. You can post again once they are checked.`,
    };
  }

  if (hasScamPhrase(text)) return { action: "hold", reason: "scam_wording" };
  const links = summarizeLinks(text);
  if (links.flagged.length > 0) return { action: "hold", reason: "flagged_site" };

  const hidden = recent.filter((item) => item.status === "HIDDEN").length;
  if (hidden >= HIDDEN_BEFORE_HOLD) return { action: "hold", reason: "hidden_before" };

  if (links.other.length === 0 && links.known.length === 0) return { action: "allow" };

  const since = now.getTime() - WEEK_MS;
  const week = recent.filter((item) => item.createdAt.getTime() >= since).map((item) => summarizeLinks(item.text));
  const withOther = week.filter((l) => l.other.length + l.flagged.length > 0).length;
  const withAny = week.filter((l) => l.other.length + l.flagged.length + l.known.length > 0).length;
  const overLimit =
    (links.other.length > 0 && withOther >= OTHER_LINKS_PER_WEEK) || withAny >= KNOWN_LINKS_PER_WEEK;
  return overLimit ? { action: "hold", reason: "too_many_links" } : { action: "allow" };
}
