/** Message builders for the bot. Pure: text is Telegram HTML, buttons are inline. */

import { inviteUrl } from "@/lib/referrals/invite";
import {
  INSTAGRAM_URL,
  TELEGRAM_GROUP_URL,
  TELEGRAM_RULES_URL,
  telegramAppUrl,
} from "./config";
import type { OutgoingMessage, TgInlineButton, TgReplyMarkup, TgUser } from "./types";

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** A clickable mention that works with or without a public username. */
export function mentionHtml(user: TgUser): string {
  const name = [user.first_name, user.last_name].filter(Boolean).join(" ").trim() || "there";
  return `<a href="tg://user?id=${user.id}">${escapeHtml(name.slice(0, 64))}</a>`;
}

/** "Open CampusLoop" opens the web app inside Telegram in private chats; groups only allow plain links. */
function openAppButton(where: "private" | "group", campaign?: string): TgInlineButton {
  const url = telegramAppUrl("/feeds", where === "private" ? "bot" : "group", campaign);
  return where === "private" ? { text: "Open CampusLoop", web_app: { url } } : { text: "Open CampusLoop", url };
}

const GROUP_BUTTON: TgInlineButton = { text: "Join the group", url: TELEGRAM_GROUP_URL };
const INSTAGRAM_BUTTON: TgInlineButton = { text: "Instagram", url: INSTAGRAM_URL };

/** The standard private-chat keyboard: app on top, group and Instagram below. */
export function privateKeyboard(campaign?: string): TgReplyMarkup {
  return { inline_keyboard: [[openAppButton("private", campaign)], [GROUP_BUTTON, INSTAGRAM_BUTTON]] };
}

export function startMessage(user?: TgUser): OutgoingMessage {
  const hi = user ? `Hi ${escapeHtml(user.first_name.slice(0, 64))}.` : "Hi.";
  return {
    text: [
      `${hi} This is the CampusLoop bot.`,
      "",
      "CampusLoop is the app for students at Indian colleges: your campus feed, events, notes, internships and people from your college.",
      "",
      "Tap <b>Open CampusLoop</b> to get started, or join the Telegram group to talk to other students.",
    ].join("\n"),
    reply_markup: privateKeyboard("start"),
  };
}

export function startGroupMessage(): OutgoingMessage {
  return {
    text: [
      "The CampusLoop group is where students meet, share events and help each other out.",
      "",
      "Join it, say hi in <b>Introductions</b> and read the pinned rules.",
    ].join("\n"),
    reply_markup: { inline_keyboard: [[GROUP_BUTTON], [openAppButton("private", "start_group"), INSTAGRAM_BUTTON]] },
  };
}

export function startRefMessage(username: string): OutgoingMessage {
  const link = `${inviteUrl(username)}&utm_source=telegram&utm_medium=bot&utm_campaign=ref`;
  return {
    text: [
      `<b>@${escapeHtml(username)}</b> invited you to CampusLoop.`,
      "",
      "Sign up with this link so they get credit for the invite:",
      `<a href="${escapeHtml(link)}">${escapeHtml(link.replace(/^https:\/\//, "").split("&")[0])}</a>`,
    ].join("\n"),
    reply_markup: {
      inline_keyboard: [[{ text: "Join CampusLoop", url: link }], [GROUP_BUTTON, INSTAGRAM_BUTTON]],
    },
  };
}

export function appMessage(where: "private" | "group"): OutgoingMessage {
  return {
    text: "Open CampusLoop: your campus feed, events, notes and people from your college.",
    reply_markup: { inline_keyboard: [[openAppButton(where, "app")]] },
  };
}

export function joinMessage(): OutgoingMessage {
  const url = telegramAppUrl("/join", "bot", "join");
  return {
    text: [
      "Join CampusLoop free. Sign up with your college email to get the verified badge, or use any email and pick your college.",
    ].join("\n"),
    reply_markup: { inline_keyboard: [[{ text: "Sign up", url }], [GROUP_BUTTON, INSTAGRAM_BUTTON]] },
  };
}

export function eventsMessage(): OutgoingMessage {
  const url = telegramAppUrl("/events", "bot", "events");
  return {
    text: "Fests, hackathons, workshops and meetups from colleges across India.",
    reply_markup: { inline_keyboard: [[{ text: "See events", web_app: { url } }], [GROUP_BUTTON]] },
  };
}

export function inviteMessage(): OutgoingMessage {
  const url = telegramAppUrl("/invites", "bot", "invite");
  return {
    text: [
      "Every CampusLoop account has its own invite link: <code>campusloop.space/join?invite=yourusername</code>",
      "",
      "Friends who sign up from your link count as your invites. Open <b>Invites</b> to copy your link, share a story card and see the leaderboard.",
    ].join("\n"),
    reply_markup: { inline_keyboard: [[{ text: "My invite link", web_app: { url } }], [GROUP_BUTTON]] },
  };
}

export function instagramMessage(): OutgoingMessage {
  return {
    text: "Follow <b>@campusloop.space</b> on Instagram for campus reels, memes and updates.",
    reply_markup: { inline_keyboard: [[INSTAGRAM_BUTTON]] },
  };
}

export function helpMessage(): OutgoingMessage {
  return {
    text: [
      "<b>What I can do</b>",
      "/app - open CampusLoop",
      "/join - sign up",
      "/events - campus events",
      "/invite - your invite links",
      "/points - your Loop Points",
      "/leaderboard - top this week",
      "/me - your linked account",
      "/instagram - our Instagram",
      "/help - this list",
    ].join("\n"),
    reply_markup: privateKeyboard("help"),
  };
}

export function rulesMessage(): OutgoingMessage {
  return {
    text: `Read the group rules here: <a href="${TELEGRAM_RULES_URL}">pinned rules</a>. Short version: be kind, no spam, no promo without asking an admin.`,
    reply_markup: { inline_keyboard: [[{ text: "Read the rules", url: TELEGRAM_RULES_URL }]] },
  };
}

export function groupHelpMessage(): OutgoingMessage {
  return {
    text: ["/app - open CampusLoop", "/rules - group rules", "/help - this list"].join("\n"),
  };
}

/** One welcome for everyone who joined in the same moment. */
export function welcomeMessage(users: TgUser[]): OutgoingMessage {
  const names = users.slice(0, 10).map(mentionHtml);
  const who = names.length <= 1 ? (names[0] ?? "there") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return {
    text: [
      `Welcome to CampusLoop, ${who}!`,
      "",
      "Say hi here: your college, your year and what you're into. Read the pinned rules before posting.",
    ].join("\n"),
    reply_markup: {
      inline_keyboard: [
        [openAppButton("group", "welcome")],
        [{ text: "Rules", url: TELEGRAM_RULES_URL }, INSTAGRAM_BUTTON],
      ],
    },
  };
}

// ─── Account linking and points ───

const fmtPoints = (n: number) => n.toLocaleString("en-IN");

/** "Connect" opens Settings, where the app makes a one-time link. */
export function connectButton(): TgInlineButton {
  return { text: "Connect CampusLoop", web_app: { url: telegramAppUrl("/settings", "bot", "connect") } };
}

export function linkedMessage(username: string, pointsAwarded = 0): OutgoingMessage {
  return {
    text: [
      `Linked to <b>@${escapeHtml(username)}</b> ✅`,
      pointsAwarded > 0 ? `+${pointsAwarded} Loop Points for linking.` : null,
      "",
      "You now earn Loop Points in the group. /points shows your total, /invite gives you a personal group link.",
    ]
      .filter((l) => l !== null)
      .join("\n"),
    reply_markup: privateKeyboard("linked"),
  };
}

export function linkFailedMessage(reason: "used" | "expired" | "missing"): OutgoingMessage {
  const why =
    reason === "expired"
      ? "That link expired (links last 15 minutes)."
      : reason === "used"
        ? "That link was already used."
        : "That link is not valid.";
  return {
    text: `${why} Open Settings in CampusLoop and tap <b>Connect Telegram</b> again.`,
    reply_markup: { inline_keyboard: [[connectButton()]] },
  };
}

export function confirmMoveMessage(currentUsername: string, token: string): OutgoingMessage {
  return {
    text: `This Telegram account is linked to <b>@${escapeHtml(currentUsername)}</b>. Move it to the account that made this link?`,
    reply_markup: {
      inline_keyboard: [[{ text: "Move it", callback_data: `relink:${token}` }, { text: "Keep it", callback_data: "relink:no" }]],
    },
  };
}

export function notLinkedMessage(): OutgoingMessage {
  return {
    text: "Your Telegram is not linked to CampusLoop yet. Link it to earn Loop Points for helping in the group.",
    reply_markup: { inline_keyboard: [[connectButton()]] },
  };
}

export function meMessage(a: { username: string; displayName: string; points: number; inGroup: boolean; dmAlerts: boolean }): OutgoingMessage {
  return {
    text: [
      `<b>${escapeHtml(a.displayName)}</b> (@${escapeHtml(a.username)})`,
      `Loop Points: <b>${fmtPoints(a.points)}</b>`,
      `In the group: ${a.inGroup ? "yes" : "no"}`,
      `DM alerts: ${a.dmAlerts ? "on" : "off"} (change in Settings)`,
      "",
      "/unlink to disconnect.",
    ].join("\n"),
    reply_markup: privateKeyboard("me"),
  };
}

export function pointsMessage(p: { total: number; telegramToday: number; telegramWeek: number }): OutgoingMessage {
  return {
    text: [
      `Loop Points: <b>${fmtPoints(p.total)}</b>`,
      `From Telegram today: ${fmtPoints(p.telegramToday)} (max 100)`,
      `From Telegram this week: ${fmtPoints(p.telegramWeek)}`,
      "",
      "<b>How to earn here</b>",
      "+5 first real message of the day in the group",
      "+10 a post in Study Help or Internships &amp; Jobs that gets 3+ reactions (3 a day)",
      "+25 each friend who joins with your /invite link and links CampusLoop",
    ].join("\n"),
  };
}

export function leaderboardMessage(rows: Array<{ username: string; points: number }>, title = "Top this week on Telegram"): OutgoingMessage {
  if (rows.length === 0) return { text: `<b>${escapeHtml(title)}</b>\nNobody yet. Be the first: link your account and say hi in the group.` };
  return {
    text: [
      `🏆 <b>${escapeHtml(title)}</b>`,
      ...rows.map((r, i) => `${i + 1}. @${escapeHtml(r.username)} · ${fmtPoints(r.points)} LP`),
    ].join("\n"),
  };
}

export function personalInviteMessage(link: string): OutgoingMessage {
  return {
    text: [
      "Your personal link to the CampusLoop group:",
      `<code>${escapeHtml(link)}</code>`,
      "",
      "Each friend who joins with it and links a CampusLoop account gets you +25 Loop Points (up to 10 a day).",
      "",
      "Your CampusLoop invite link for the app is on the Invites page.",
    ].join("\n"),
    reply_markup: { inline_keyboard: [[{ text: "Invites page", web_app: { url: telegramAppUrl("/invites", "bot", "invite") } }]] },
  };
}

export function unlinkedMessage(): OutgoingMessage {
  return { text: "Disconnected. Your Loop Points stay on your CampusLoop account.", reply_markup: { inline_keyboard: [[connectButton()]] } };
}

export function nudgeMessage(): OutgoingMessage {
  return {
    text: "Tip: link your CampusLoop account to earn Loop Points here. Open @campusloopbot and send /start.",
    reply_markup: { inline_keyboard: [[{ text: "Link my account", url: "https://t.me/campusloopbot?start=connect" }]] },
  };
}

/** Private DM alert. Never includes message text. */
export function dmAlertMessage(kind: "message" | "match" | "ask" | "invite" | "reply" | "mention"): OutgoingMessage {
  const map = {
    message: { text: "💬 New message on CampusLoop", path: "/chat", button: "Open chats" },
    match: { text: "💘 You have a Secret Crush match on CampusLoop", path: "/crush", button: "See your match" },
    ask: { text: "📩 New anonymous message on your Ask link", path: "/ask", button: "Read it" },
    invite: { text: "🤝 A friend joined CampusLoop with your invite. Loop Points added.", path: "/invites", button: "See invites" },
    reply: { text: "↩️ Someone replied to you on CampusLoop", path: "/notifications", button: "See the reply" },
    mention: { text: "📣 Someone mentioned you on CampusLoop", path: "/notifications", button: "See it" },
  }[kind];
  return {
    text: map.text,
    reply_markup: { inline_keyboard: [[{ text: map.button, web_app: { url: telegramAppUrl(map.path, "bot", `dm_${kind}`) } }]] },
  };
}
