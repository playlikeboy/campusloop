/**
 * Pure formatters for the private "Campusloop Logs" Telegram group.
 * Every value from users passes through escapeHtml. No emails (domain only),
 * no private message bodies, no crush targets, no anonymous authors.
 */

import { escapeHtml } from "./messages";

const SITE = "https://campusloop.space";

export type AdminEventType =
  | "signup"
  | "onboarded"
  | "verified"
  | "invite"
  | "post"
  | "confession"
  | "crush_match"
  | "ask"
  | "report"
  | "event"
  | "upload"
  | "tg_link";

export interface LogPerson {
  displayName: string;
  username: string;
  college?: string | null;
  verified?: boolean;
  emailDomain?: string | null;
}

/** Everything a formatter needs, already loaded from the database. */
export interface ResolvedAdminEvent {
  type: AdminEventType;
  /** Running total for the title, e.g. "Post #1,204". */
  total: number;
  today?: number;
  week?: number;
  person?: LogPerson | null;
  /** Second person (the invited student for #invite). */
  other?: LogPerson | null;
  college?: string | null;
  source?: string | null;
  preview?: string | null;
  title?: string | null;
  reason?: string | null;
  targetType?: string | null;
  method?: string | null;
  telegramUsername?: string | null;
  link?: string | null;
  anonymous?: boolean;
  /** Set when the spam check sent the post to the review queue. */
  heldFor?: string | null;
}

const fmt = (n: number) => n.toLocaleString("en-IN");

export function previewText(text: string | null | undefined, max = 120): string {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export function emailDomain(email: string | null | undefined): string | null {
  const domain = email?.split("@")[1]?.trim().toLowerCase();
  return domain || null;
}

function personLine(p: LogPerson): string {
  const u = encodeURIComponent(p.username);
  return `👤 ${escapeHtml(p.displayName)} (@${escapeHtml(p.username)}) · <a href="${SITE}/profile/${u}">profile</a> · <a href="${SITE}/admin/users?q=${u}">admin</a>`;
}

function collegeLine(p: LogPerson): string {
  const college = p.college ? escapeHtml(p.college) : "No college yet";
  const verified = p.verified ? "✅ verified" : "not verified";
  const domain = p.emailDomain ? ` · ✉️ ${escapeHtml(p.emailDomain)}` : "";
  return `🎓 ${college} · ${verified}${domain}`;
}

function counters(e: ResolvedAdminEvent, noun: string): string | null {
  if (e.today === undefined && e.week === undefined) return null;
  const parts = [
    e.today !== undefined ? `Today: ${fmt(e.today)} ${noun}` : null,
    e.week !== undefined ? `Week: ${fmt(e.week)}` : null,
    `Total: ${fmt(e.total)}`,
  ].filter(Boolean);
  return `📊 ${parts.join(" · ")}`;
}

const HEAD: Record<AdminEventType, { emoji: string; title: string; noun: string }> = {
  signup: { emoji: "🟢", title: "New member", noun: "signups" },
  onboarded: { emoji: "🎓", title: "Onboarded", noun: "onboarded" },
  verified: { emoji: "✅", title: "Verified student", noun: "verified" },
  invite: { emoji: "🤝", title: "Invite credited", noun: "invites" },
  post: { emoji: "📝", title: "Post", noun: "posts" },
  confession: { emoji: "🤫", title: "Confession", noun: "confessions" },
  crush_match: { emoji: "💘", title: "Crush match", noun: "matches" },
  ask: { emoji: "💬", title: "Ask message", noun: "asks" },
  report: { emoji: "🚩", title: "Report", noun: "reports" },
  event: { emoji: "📅", title: "Event", noun: "events" },
  upload: { emoji: "📚", title: "Study upload", noun: "uploads" },
  tg_link: { emoji: "🔗", title: "Telegram linked", noun: "links" },
};

export function formatAdminEvent(e: ResolvedAdminEvent): string {
  const head = HEAD[e.type];
  const lines: (string | null)[] = [`${head.emoji} <b>${head.title} #${fmt(e.total)}</b>`];
  const p = e.person;

  switch (e.type) {
    case "signup":
    case "onboarded":
      if (p) lines.push(personLine(p), collegeLine(p));
      lines.push(`🔗 Came from: ${escapeHtml(e.source || "direct")}`);
      break;
    case "verified":
      if (p) lines.push(personLine(p), collegeLine(p));
      if (e.method) lines.push(`🔐 Method: ${escapeHtml(e.method)}`);
      break;
    case "invite":
      if (p) lines.push(`📣 Inviter: @${escapeHtml(p.username)}`);
      if (e.other) lines.push(`➕ Joined: @${escapeHtml(e.other.username)}${e.other.college ? ` · ${escapeHtml(e.other.college)}` : ""}`);
      break;
    case "post":
      if (e.anonymous) lines.push("🎭 Anonymous");
      else if (p) lines.push(personLine(p));
      if (e.preview) lines.push(`💭 ${escapeHtml(previewText(e.preview))}`);
      if (e.heldFor) {
        lines.push(`⏳ Held: ${escapeHtml(e.heldFor)} · <a href="${SITE}/admin/moderation?view=held">review</a>`);
      }
      break;
    case "confession":
      // Never the author.
      if (e.college) lines.push(`🎓 ${escapeHtml(e.college)}`);
      if (e.preview) lines.push(`💭 ${escapeHtml(previewText(e.preview))}`);
      lines.push(`🛡 <a href="${SITE}/admin/confessions">review confessions</a>`);
      break;
    case "crush_match":
      lines.push(`💞 A match at ${escapeHtml(e.college || "a college")}`);
      break;
    case "ask":
      break;
    case "report":
      lines.push(`⚠️ Reason: ${escapeHtml(previewText(e.reason, 80) || "not given")}`);
      if (e.targetType) lines.push(`🎯 Target: ${escapeHtml(e.targetType.toLowerCase())}`);
      lines.push(`🛡 <a href="${SITE}/admin/reports">open reports</a>`);
      break;
    case "event":
    case "upload":
      if (e.title) lines.push(`🏷 ${escapeHtml(previewText(e.title, 100))}`);
      if (p) lines.push(personLine(p));
      if (e.college) lines.push(`🎓 ${escapeHtml(e.college)}`);
      if (e.type === "upload") lines.push(`🛡 <a href="${SITE}/admin/academics">review uploads</a>`);
      break;
    case "tg_link":
      if (p) lines.push(personLine(p));
      if (e.telegramUsername) lines.push(`✈️ Telegram: @${escapeHtml(e.telegramUsername)}`);
      break;
  }

  if (e.link) lines.push(`🔎 <a href="${escapeHtml(e.link)}">open</a>`);
  lines.push(counters(e, head.noun));
  lines.push(`#${e.type}`);
  return lines.filter((l): l is string => Boolean(l)).join("\n");
}

export interface DigestStats {
  signups: number;
  onboarded: number;
  verified: number;
  posts: number;
  confessions: number;
  comments: number;
  asks: number;
  dau: number;
  wau: number;
  totalMembers: number;
  topCollege?: { name: string; signups: number } | null;
  topPost?: { id: string; preview: string; score: number } | null;
  telegramPoints?: number;
  droppedLogs?: number;
  /** Weekly: new-member activation over 30 days (activationDigestLine), plain text. */
  activation?: string | null;
}

export function formatDigest(s: DigestStats, date: string): string {
  const lines: (string | null)[] = [
    `📈 <b>Daily digest · ${escapeHtml(date)}</b>`,
    "<i>Last 24 hours, real accounts only</i>",
    "",
    `🟢 Signups: <b>${fmt(s.signups)}</b> · 🎓 Onboarded: ${fmt(s.onboarded)} · ✅ Verified: ${fmt(s.verified)}`,
    `📝 Posts: <b>${fmt(s.posts)}</b> · 🤫 Confessions: ${fmt(s.confessions)} · 💬 Comments: ${fmt(s.comments)}`,
    `💌 Ask messages: ${fmt(s.asks)}`,
    `👥 DAU: <b>${fmt(s.dau)}</b> · WAU: ${fmt(s.wau)} · Members: ${fmt(s.totalMembers)}`,
    s.topCollege ? `🏫 Top college: ${escapeHtml(s.topCollege.name)} (${fmt(s.topCollege.signups)} signups)` : null,
    s.topPost
      ? `🔥 Top post: <a href="${SITE}/post/${encodeURIComponent(s.topPost.id)}">${escapeHtml(previewText(s.topPost.preview, 90) || "(no text)")}</a> · score ${fmt(s.topPost.score)}`
      : null,
    s.telegramPoints !== undefined ? `✈️ Telegram points awarded: ${fmt(s.telegramPoints)}` : null,
    s.droppedLogs ? `⏳ Logs skipped by the rate limit: ${fmt(s.droppedLogs)}` : null,
    s.activation ? `🚀 ${escapeHtml(s.activation)}` : null,
    "",
    "#digest",
  ];
  return lines.filter((l): l is string => l !== null).join("\n");
}
