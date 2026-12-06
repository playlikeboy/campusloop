/**
 * The invite loop: rules shared by the cron sweep, the invite sheet, the
 * profile badge and the tests. Pure, no database or network, safe for client
 * and server.
 *
 * - Applause: when someone joins from a member's link, @campusloop thanks the
 *   inviter in public (at most one post per inviter per IST day).
 * - Connector badges at 1, 3 and 10 successful invites.
 * - College milestones at 5, 10, 25, 50, 100 and 250 real members.
 * - "Top connectors this week" on Sunday evening, IST.
 *
 * Every number in a post is a real count passed in by the caller.
 */

import { seededRandom } from "@/lib/welcome-dms/messages";

export const OFFICIAL_USERNAME = "campusloop";
/** On applause posts and the weekly shoutout; the reply chips look for it. */
export const CONNECTOR_TAG = "#CampusLoopConnector";
export const MILESTONE_TAG = "#CampusLoopMilestone";
/** The hidden placeholder campus for members without a college. Never counted or celebrated. */
export const PLACEHOLDER_SLUG = "viewer-hub";
const INVITES_PATH = "campusloop.space/invites";

export function isInviteLoopEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.INVITE_APPLAUSE_ENABLED !== "false";
}

/* ------------------------------------------------------------------ */
/* Connector badges                                                    */
/* ------------------------------------------------------------------ */

export interface ConnectorTier {
  key: "connector_1" | "connector_3" | "connector_10";
  invites: number;
  title: string;
}

/** Lowest first. Keys match the badges in src/constants/play.ts. */
export const CONNECTOR_TIERS: readonly ConnectorTier[] = [
  { key: "connector_1", invites: 1, title: "Connector" },
  { key: "connector_3", invites: 3, title: "Campus Ambassador" },
  { key: "connector_10", invites: 10, title: "Founding Legend" },
];

/** Every tier reached with this many successful invites. */
export function connectorTiersFor(invites: number): ConnectorTier[] {
  return CONNECTOR_TIERS.filter((t) => invites >= t.invites);
}

/** The highest tier reached, or null under 1 invite. Shown next to the name on profiles. */
export function connectorTier(invites: number | null | undefined): ConnectorTier | null {
  const reached = connectorTiersFor(Number(invites) || 0);
  return reached.length ? reached[reached.length - 1] : null;
}

/** The next tier to aim for and how many invites it still needs. */
export function nextConnectorTier(invites: number): { tier: ConnectorTier; needed: number } | null {
  const next = CONNECTOR_TIERS.find((t) => invites < t.invites);
  return next ? { tier: next, needed: next.invites - invites } : null;
}

/* ------------------------------------------------------------------ */
/* Applause                                                            */
/* ------------------------------------------------------------------ */

/** Applause posts per cron run, across all inviters. */
export const APPLAUSE_POSTS_PER_RUN = 3;
/** Inviter notifications per cron run. */
export const JOIN_NOTICES_PER_RUN = 20;
/** Only joins credited this recently are applauded. */
export const APPLAUSE_WINDOW_DAYS = 7;
/** Newcomers named in one applause post; the rest are counted. */
export const APPLAUSE_MAX_TAGS = 4;

export interface PendingJoin {
  inviterId: string;
  invitedId: string;
}

/**
 * Which inviters get an applause post this run: those with joins not yet in a
 * post and no applause post yet today (IST). Oldest joins first, capped per run.
 * Joins left over because the inviter was already applauded today wait for the
 * next day's run and go into one combined post.
 */
export function planApplause(
  pending: PendingJoin[],
  applaudedToday: ReadonlySet<string>,
  limit = APPLAUSE_POSTS_PER_RUN
): { inviterId: string; invitedIds: string[] }[] {
  const byInviter = new Map<string, string[]>();
  for (const j of pending) {
    if (applaudedToday.has(j.inviterId)) continue;
    const list = byInviter.get(j.inviterId) ?? [];
    if (!list.includes(j.invitedId)) list.push(j.invitedId);
    byInviter.set(j.inviterId, list);
  }
  return [...byInviter.entries()].slice(0, Math.max(0, limit)).map(([inviterId, invitedIds]) => ({ inviterId, invitedIds }));
}

function pick<T>(rand: () => number, items: readonly T[]): T {
  return items[Math.floor(rand() * items.length) % items.length];
}

/** "@a", "@a and @b", "@a, @b and @c", "@a, @b and 3 more". */
export function joinHandles(usernames: string[], max = APPLAUSE_MAX_TAGS): string {
  const handles = usernames.map((u) => `@${u}`);
  if (handles.length <= 1) return handles[0] ?? "";
  if (handles.length > max) {
    const shown = handles.slice(0, max - 1);
    return `${shown.join(", ")} and ${handles.length - shown.length} more`;
  }
  return `${handles.slice(0, -1).join(", ")} and ${handles[handles.length - 1]}`;
}

function friendsLine(total: number): string {
  return total === 1 ? "1 friend" : `${total} friends`;
}

/**
 * The public thank-you from @campusloop. `total` is the inviter's real count of
 * successful invites; `newTier` names a badge they just reached, if any.
 */
export function buildApplausePost({
  inviter,
  newcomers,
  total,
  newTier = null,
  seed,
}: {
  inviter: string;
  newcomers: string[];
  total: number;
  newTier?: string | null;
  seed: string;
}): string {
  const rand = seededRandom(`applause:${seed}`);
  const who = joinHandles(newcomers);
  const several = newcomers.length > 1;
  const count = friendsLine(total);
  const first = !several && total === 1;

  const lines = several
    ? [
        `👏 @${inviter} brought ${who} to CampusLoop. That's ${count} so far!`,
        `${who} joined from @${inviter}'s link 🎉 That makes ${count} so far.`,
        `Big thanks to @${inviter} for bringing ${who} here 🙌 ${count} invited so far.`,
      ]
    : first
      ? [
          `👏 @${inviter} brought ${who} to CampusLoop. Their first invite!`,
          `${who} joined from @${inviter}'s link 🎉 First friend in, nice one.`,
          `Big thanks to @${inviter} for bringing ${who} here 🙌 That's their first invite.`,
        ]
      : [
          `👏 @${inviter} brought ${who} to CampusLoop. That's ${count} so far!`,
          `${who} joined from @${inviter}'s link 🎉 That makes ${count} so far.`,
          `Big thanks to @${inviter} for bringing ${who} here 🙌 ${count} invited so far.`,
        ];
  const closers = several
    ? ["Say hi to everyone 👋", "Drop a welcome below 💜", "Give them a warm welcome 👋"]
    : ["Say hi to both of them 👋", "Drop a welcome below 💜", "Give them a warm welcome 👋"];

  const parts = [pick(rand, lines), pick(rand, closers)];
  if (newTier) parts.push(`@${inviter} is now a ${newTier} 🏅`);
  return `${parts.join("\n\n")}\n\n${CONNECTOR_TAG}`;
}

/** The inviter's notification text, e.g. "Riya joined from your link 🎉 +50 LP". */
export function joinNoticeText(name: string, points: number, newTier?: string | null): string {
  const base = `${name} joined from your link 🎉 +${points} LP`;
  return newTier ? `${base}. You're now a ${newTier}!` : base;
}

/* ------------------------------------------------------------------ */
/* College milestones                                                  */
/* ------------------------------------------------------------------ */

export const COLLEGE_MILESTONES = [5, 10, 25, 50, 100, 250] as const;
/** Milestone posts per cron run, across all colleges. */
export const MILESTONE_POSTS_PER_RUN = 2;
/** A milestone counts as "just reached" when it was crossed in this window. */
export const MILESTONE_LOOKBACK_DAYS = 7;
export const MILESTONE_TOP_INVITERS = 3;

/**
 * The milestone to celebrate: the highest one crossed between `before` (real
 * members a week ago) and `now`, if not celebrated already. Old crossings are
 * never celebrated late, so turning this on does not flood every campus.
 */
export function pickMilestone(now: number, before: number, celebrated: ReadonlySet<number> = new Set()): number | null {
  const crossed = COLLEGE_MILESTONES.filter((m) => before < m && now >= m && !celebrated.has(m));
  return crossed.length ? crossed[crossed.length - 1] : null;
}

/** Full name when it is short enough to read in a message, else the part before the first comma. */
export function shortCollegeName(name: string | null | undefined): string | null {
  const full = (name ?? "").replace(/\s+/g, " ").trim();
  if (!full) return null;
  if (full.length <= 40) return full;
  return full.split(",")[0]?.trim() || full;
}

export function buildMilestonePost({
  collegeName,
  milestone,
  members,
  topInviters,
  seed,
}: {
  collegeName: string;
  milestone: number;
  members: number;
  topInviters: string[];
  seed: string;
}): string {
  const rand = seededRandom(`milestone:${seed}`);
  const college = shortCollegeName(collegeName) ?? collegeName;
  const here = members === milestone ? `${members} of you are here now.` : `${members} of you are here now, and counting.`;
  const opener = pick(rand, [
    `🎉 ${college} just passed ${milestone} members on CampusLoop! ${here}`,
    `🎉 ${milestone} members from ${college}! ${here}`,
    `🎉 ${college} hit ${milestone} members on CampusLoop. ${here}`,
  ]);
  const parts = [opener];
  const handles = topInviters.slice(0, MILESTONE_TOP_INVITERS).map((u) => `@${u}`);
  if (handles.length) {
    parts.push(
      `Thanks to ${handles.length === 1 ? handles[0] : `${handles.slice(0, -1).join(" ")} and ${handles[handles.length - 1]}`} for bringing the most people 💜`
    );
  }
  parts.push(`Know someone from ${college} who isn't here yet? Send them your invite link: ${INVITES_PATH}`);
  return `${parts.join("\n\n")}\n\n${MILESTONE_TAG}`;
}

/* ------------------------------------------------------------------ */
/* Weekly shoutout                                                     */
/* ------------------------------------------------------------------ */

/** The shoutout goes up on Sunday from this IST hour, so the whole week counts. */
export const WEEKLY_SHOUTOUT_IST_HOUR = 18;
export const WEEKLY_TOP = 3;

const IST_OFFSET_MS = 330 * 60 * 1000;

/** True on Sunday from 18:00 IST until midnight IST. */
export function isWeeklyShoutoutTime(now: Date = new Date()): boolean {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return ist.getUTCDay() === 0 && ist.getUTCHours() >= WEEKLY_SHOUTOUT_IST_HOUR;
}

export interface ConnectorCount {
  username: string;
  invites: number;
}

/** Null when nobody invited anyone: the shoutout is skipped. */
export function buildWeeklyShoutout(leaders: ConnectorCount[], seed: string): string | null {
  const top = leaders.filter((l) => l.invites > 0).slice(0, WEEKLY_TOP);
  if (!top.length) return null;
  const rand = seededRandom(`weekly:${seed}`);
  const medals = ["🥇", "🥈", "🥉"];
  const rows = top.map((l, i) => `${medals[i]} @${l.username} brought ${friendsLine(l.invites)}`);
  const thanks = pick(rand, [
    "Thank you for growing CampusLoop 💜",
    "You make this place feel like home 💜",
    "Every new face here is thanks to people like you 💜",
  ]);
  return `🏆 Top connectors this week\n\n${rows.join("\n")}\n\n${thanks} Get your own invite link at ${INVITES_PATH}\n\n${CONNECTOR_TAG}`;
}

/* ------------------------------------------------------------------ */
/* Share text                                                          */
/* ------------------------------------------------------------------ */

/** Below this many real members the message does not quote the college count. */
export const SHARE_MIN_MEMBERS = 3;

/**
 * The prewritten WhatsApp / class group message. `members` is the real member
 * count of the sender's college, or null when they have no real college.
 */
export function buildInviteMessage({
  collegeName,
  members,
  link,
}: {
  collegeName: string | null;
  members: number | null;
  link: string;
}): string {
  const college = shortCollegeName(collegeName);
  const what = "confessions, events, free courses";
  if (college && members && members >= SHARE_MIN_MEMBERS) {
    return `${members} people from ${college} are already on CampusLoop: ${what}. Join with my link: ${link}`;
  }
  if (college) return `Our college ${college} is on CampusLoop: ${what}. Join with my link: ${link}`;
  return `I'm on CampusLoop, the app for college students: ${what}. Join with my link: ${link}`;
}

export function whatsappShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** The story image for a member: /api/invites/story?u=<username>. */
export function inviteStoryPath(username: string): string {
  return `/api/invites/story?u=${encodeURIComponent(username.toLowerCase())}`;
}

/* ------------------------------------------------------------------ */
/* "Bring your friends?" moments                                       */
/* ------------------------------------------------------------------ */

/** Comments from other people on your post before the nudge shows. */
export const NUDGE_COMMENTS = 3;

/** At most one invite nudge per IST day. `lastShown` is the stored YYYY-MM-DD. */
export function canShowInviteNudge(lastShown: string | null | undefined, now: Date = new Date()): boolean {
  const today = new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
  return lastShown !== today;
}

export function nudgeDay(now: Date = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}
