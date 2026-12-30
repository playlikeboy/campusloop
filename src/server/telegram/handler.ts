/**
 * Routes one Telegram update. All I/O goes through `deps`, so the whole flow
 * is unit tested with a mocked API, store and members service.
 */

import type { TelegramApi } from "./api";
import { parseCommand, parseStartPayload } from "./commands";
import { TELEGRAM_BOT_ID, TELEGRAM_GROUP_CHAT_ID, TELEGRAM_TOPICS } from "./config";
import {
  escapeHtml,
  appMessage,
  confirmMoveMessage,
  eventsMessage,
  groupHelpMessage,
  helpMessage,
  instagramMessage,
  inviteMessage,
  joinMessage,
  leaderboardMessage,
  linkedMessage,
  linkFailedMessage,
  meMessage,
  notLinkedMessage,
  nudgeMessage,
  personalInviteMessage,
  pointsMessage,
  rulesMessage,
  startGroupMessage,
  startMessage,
  startRefMessage,
  unlinkedMessage,
  welcomeMessage,
} from "./messages";
import { spamReason } from "./spam";
import type {
  OutgoingMessage,
  TgCallbackQuery,
  TgChatMemberUpdated,
  TgMessage,
  TgMessageReactionUpdated,
  TgPoll,
  TgUpdate,
  TgUser,
} from "./types";

export interface TelegramStore {
  /** Message id of the last welcome in this chat, if any. */
  getLastWelcome(chatId: number): Promise<number | null>;
  setLastWelcome(chatId: number, messageId: number): Promise<void>;
  /** Remembers that a user joined now (for the 24h new-member rule). */
  markJoined(chatId: number, userId: number): Promise<void>;
  /** true / false when known, null when join times are not tracked. */
  isRecentJoiner(chatId: number, userId: number): Promise<boolean | null>;
  /** First caller for a user's join wins, so the two join updates welcome once. */
  claimWelcome(chatId: number, userId: number): Promise<boolean>;
}

export interface LinkedAccount {
  profileId: string;
  telegramUserId: number;
  username: string;
  displayName: string;
  points: number;
  linkedAt: Date;
  inGroup: boolean;
  dmAlerts: boolean;
  groupInviteLink: string | null;
  lastMessageHash: string | null;
}

export type LinkResult =
  | { status: "linked"; account: LinkedAccount; pointsAwarded?: number; alreadyLinked?: boolean }
  | { status: "confirm_move"; currentUsername: string }
  | { status: "used" | "expired" | "missing" };

/** Linked accounts and Telegram Loop Points (src/server/telegram/members.ts). */
export interface TelegramMembers {
  findByTelegramId(telegramUserId: number): Promise<LinkedAccount | null>;
  linkWithToken(token: string, user: TgUser, options: { move: boolean }): Promise<LinkResult>;
  unlink(telegramUserId: number): Promise<boolean>;
  pointsSummary(account: LinkedAccount): Promise<{ total: number; telegramToday: number; telegramWeek: number }>;
  leaderboard(): Promise<Array<{ username: string; points: number }>>;
  personalInviteLink(account: LinkedAccount): Promise<string | null>;
  onJoin(update: TgChatMemberUpdated): Promise<void>;
  onLeave(update: TgChatMemberUpdated): Promise<void>;
  onGroupMessage(message: TgMessage): Promise<"nudge" | "rewarded" | "none">;
  onReaction(update: TgMessageReactionUpdated): Promise<void>;
}

export interface HandlerDeps {
  api: TelegramApi;
  store: TelegramStore;
  /** Optional: without it, linking and points are off. */
  members?: TelegramMembers;
  /** The group where welcome, anti-spam and rewards run. Defaults to the CampusLoop group. */
  groupChatId?: number;
  /** Live vote counts for the bot's own scheduled polls. */
  onPoll?: (poll: TgPoll) => Promise<void>;
  /** Optional AI reply (Loopy). Returns plain text, or null to stay quiet. */
  buddy?: (input: {
    text: string;
    fromName?: string | null;
    topicName?: string | null;
    isMention: boolean;
    isReplyToBot: boolean;
    fromIsBot?: boolean;
  }) => Promise<string | null>;
}

const TOPIC_NAMES: Record<number, string> = {
  [TELEGRAM_TOPICS.announcements]: "Announcements",
  [TELEGRAM_TOPICS.introductions]: "Introductions",
  [TELEGRAM_TOPICS.events]: "Events",
  [TELEGRAM_TOPICS.jobs]: "Internships & Jobs",
  [TELEGRAM_TOPICS.studyHelp]: "Study Help",
  [TELEGRAM_TOPICS.memes]: "Memes",
  [TELEGRAM_TOPICS.feedback]: "Feedback & Bugs",
};

/** Asks Loopy for a reply; any failure means no reply, never a crash. */
async function buddyText(message: TgMessage, deps: HandlerDeps, isMention: boolean, isReplyToBot: boolean) {
  if (!deps.buddy || !message.text || message.from?.is_bot) return null;
  try {
    const reply = await deps.buddy({
      text: message.text.replace(/@campusloopbot\b/gi, "").trim(),
      fromName: message.from?.first_name ?? null,
      topicName: message.message_thread_id ? (TOPIC_NAMES[message.message_thread_id] ?? null) : null,
      isMention,
      isReplyToBot,
      fromIsBot: false,
    });
    return reply?.trim() ? reply.trim() : null;
  } catch {
    return null;
  }
}

export type HandleResult =
  | "private_reply"
  | "group_command"
  | "welcomed"
  | "spam_deleted"
  | "service_deleted"
  | "callback"
  | "member_left"
  | "reaction"
  | "message_seen"
  | "poll"
  | "ignored";

const isMemberStatus = (status: string, isMember?: boolean) =>
  status === "member" || status === "administrator" || status === "creator" || (status === "restricted" && isMember === true);

export async function handleUpdate(update: TgUpdate, deps: HandlerDeps): Promise<HandleResult> {
  const groupChatId = deps.groupChatId ?? TELEGRAM_GROUP_CHAT_ID;

  if (update.callback_query) return handleCallback(update.callback_query, deps);
  if (update.poll) {
    if (!deps.onPoll) return "ignored";
    await deps.onPoll(update.poll);
    return "poll";
  }
  if (update.chat_member) return handleChatMember(update.chat_member, deps, groupChatId);

  if (update.message_reaction) {
    if (update.message_reaction.chat.id !== groupChatId || !deps.members) return "ignored";
    await deps.members.onReaction(update.message_reaction);
    return "reaction";
  }

  // Edits only go through the spam filter (spammers edit links in later).
  if (update.edited_message) {
    const m = update.edited_message;
    if (m.chat.id !== groupChatId || !m.from || m.from.is_bot) return "ignored";
    return (await moderate(m, deps)) ? "spam_deleted" : "ignored";
  }

  const message = update.message;
  if (!message) return "ignored";

  if (message.chat.type === "private") return handlePrivate(message, deps);
  if (message.chat.type === "group" || message.chat.type === "supergroup") return handleGroup(message, deps, groupChatId);
  return "ignored";
}

function staticPrivateReply(command: string | undefined): OutgoingMessage {
  switch (command) {
    case "app":
      return appMessage("private");
    case "join":
      return joinMessage();
    case "events":
      return eventsMessage();
    case "instagram":
      return instagramMessage();
    default:
      return helpMessage();
  }
}

async function linkReply(result: LinkResult, token: string): Promise<OutgoingMessage> {
  if (result.status === "linked") return linkedMessage(result.account.username, result.pointsAwarded ?? 0);
  if (result.status === "confirm_move") return confirmMoveMessage(result.currentUsername, token);
  return linkFailedMessage(result.status);
}

async function privateReply(message: TgMessage, deps: HandlerDeps): Promise<OutgoingMessage> {
  const parsed = parseCommand(message.text);
  const from = message.from;
  const members = deps.members;
  const account = async () => (members && from ? members.findByTelegramId(from.id) : null);

  switch (parsed?.command) {
    case "start": {
      const payload = parseStartPayload(parsed.args);
      if (payload.kind === "ref") return startRefMessage(payload.username);
      if (payload.kind === "group") return startGroupMessage();
      if (payload.kind === "link") {
        if (!members || !from) return linkFailedMessage("missing");
        return linkReply(await members.linkWithToken(payload.token, from, { move: false }), payload.token);
      }
      if (payload.kind === "connect") {
        const a = await account();
        return a ? meMessage(a) : notLinkedMessage();
      }
      return startMessage(from);
    }
    case "invite":
    case "invites": {
      const a = await account();
      const link = a && members ? await members.personalInviteLink(a) : null;
      return link ? personalInviteMessage(link) : inviteMessage();
    }
    case "me": {
      const a = await account();
      return a ? meMessage(a) : notLinkedMessage();
    }
    case "points": {
      const a = await account();
      return a && members ? pointsMessage(await members.pointsSummary(a)) : notLinkedMessage();
    }
    case "leaderboard":
      return leaderboardMessage(members ? await members.leaderboard() : []);
    case "unlink": {
      if (!members || !from) return notLinkedMessage();
      return (await members.unlink(from.id)) ? unlinkedMessage() : notLinkedMessage();
    }
    default:
      return staticPrivateReply(parsed?.command);
  }
}

async function handlePrivate(message: TgMessage, deps: HandlerDeps): Promise<HandleResult> {
  if (message.from?.is_bot) return "ignored";
  // Plain text (not a command) goes to Loopy first; the help text is the fallback.
  if (message.text && !parseCommand(message.text)) {
    const ai = await buddyText(message, deps, true, true);
    if (ai) {
      await deps.api.sendMessage(message.chat.id, { text: escapeHtml(ai) });
      return "private_reply";
    }
  }
  await deps.api.sendMessage(message.chat.id, await privateReply(message, deps));
  return "private_reply";
}

async function handleCallback(query: TgCallbackQuery, deps: HandlerDeps): Promise<HandleResult> {
  await deps.api.answerCallbackQuery(query.id);
  const data = query.data ?? "";
  if (data.startsWith("relink:") && deps.members) {
    const token = data.slice("relink:".length);
    if (token === "no") {
      await deps.api.sendMessage(query.from.id, { text: "Kept as it is." });
    } else {
      const result = await deps.members.linkWithToken(token, query.from, { move: true });
      await deps.api.sendMessage(query.from.id, await linkReply(result, token));
    }
  }
  return "callback";
}

async function isAdmin(chatId: number, message: TgMessage, deps: HandlerDeps): Promise<boolean> {
  // Anonymous admins post as the group itself; linked channel posts come as the channel.
  if (message.sender_chat && message.sender_chat.id === chatId) return true;
  if (!message.from) return false;
  if (message.from.id === TELEGRAM_BOT_ID || message.from.username === "GroupAnonymousBot") return true;
  const member = await deps.api.getChatMember(chatId, message.from.id);
  // Unknown (API error): treat as admin so we never delete by mistake.
  if (!member) return true;
  return member.status === "administrator" || member.status === "creator";
}

async function welcome(chatId: number, users: TgUser[], deps: HandlerDeps): Promise<boolean> {
  const fresh: TgUser[] = [];
  for (const user of users) {
    if (user.is_bot) continue;
    await deps.store.markJoined(chatId, user.id);
    if (await deps.store.claimWelcome(chatId, user.id)) fresh.push(user);
  }
  if (fresh.length === 0) return false;

  const sent = await deps.api.sendMessage(chatId, welcomeMessage(fresh), {
    message_thread_id: TELEGRAM_TOPICS.introductions,
  });
  if (!sent) return false;

  const previous = await deps.store.getLastWelcome(chatId);
  await deps.store.setLastWelcome(chatId, sent.message_id);
  if (previous && previous !== sent.message_id) await deps.api.deleteMessage(chatId, previous);
  return true;
}

async function handleChatMember(
  update: TgChatMemberUpdated,
  deps: HandlerDeps,
  groupChatId: number
): Promise<HandleResult> {
  if (update.chat.id !== groupChatId) return "ignored";
  const wasIn = isMemberStatus(update.old_chat_member.status, update.old_chat_member.is_member);
  const isIn = isMemberStatus(update.new_chat_member.status, update.new_chat_member.is_member);
  if (wasIn && !isIn) {
    await deps.members?.onLeave(update);
    return "member_left";
  }
  if (wasIn || !isIn) return "ignored";
  await deps.members?.onJoin(update);
  return (await welcome(update.chat.id, [update.new_chat_member.user], deps)) ? "welcomed" : "ignored";
}

/** Deletes the message when it is spam from a non-admin. Returns true when deleted. */
async function moderate(message: TgMessage, deps: HandlerDeps): Promise<boolean> {
  if (!message.from) return false;
  const chatId = message.chat.id;
  const recent = await deps.store.isRecentJoiner(chatId, message.from.id);
  const reason = spamReason(message, recent);
  if (!reason) return false;
  if (await isAdmin(chatId, message, deps)) return false;
  await deps.api.deleteMessage(chatId, message.message_id);
  console.info(`[telegram] deleted message ${message.message_id} from ${message.from.id}: ${reason}`);
  return true;
}

async function handleGroup(message: TgMessage, deps: HandlerDeps, groupChatId: number): Promise<HandleResult> {
  const chatId = message.chat.id;
  const isHome = chatId === groupChatId;

  // "X joined the group": welcome, then remove the service message.
  if (message.new_chat_members?.length) {
    if (!isHome) return "ignored";
    await welcome(chatId, message.new_chat_members, deps);
    await deps.api.deleteMessage(chatId, message.message_id);
    return "service_deleted";
  }

  const parsed = parseCommand(message.text);
  if (parsed && ["app", "rules", "help", "start", "leaderboard"].includes(parsed.command)) {
    const reply =
      parsed.command === "rules"
        ? rulesMessage()
        : parsed.command === "app"
          ? appMessage("group")
          : parsed.command === "leaderboard"
            ? leaderboardMessage(deps.members ? await deps.members.leaderboard() : [])
            : groupHelpMessage();
    await deps.api.sendMessage(chatId, reply, {
      message_thread_id: message.is_topic_message ? message.message_thread_id : undefined,
      reply_to_message_id: message.message_id,
    });
    return "group_command";
  }

  if (!isHome || !message.from || message.from.is_bot) return "ignored";

  // Spam earns nothing: it is deleted before any reward runs.
  if (await moderate(message, deps)) return "spam_deleted";

  if (!parsed && message.text) {
    const isMention = /@campusloopbot\b/i.test(message.text);
    const isReplyToBot = message.reply_to_message?.from?.id === TELEGRAM_BOT_ID;
    if (isMention || isReplyToBot) {
      const ai = await buddyText(message, deps, isMention, isReplyToBot);
      if (ai) {
        await deps.api.sendMessage(
          chatId,
          { text: escapeHtml(ai) },
          {
            message_thread_id: message.is_topic_message ? message.message_thread_id : undefined,
            reply_to_message_id: message.message_id,
          }
        );
      }
    }
  }

  if (deps.members && !parsed) {
    const outcome = await deps.members.onGroupMessage(message);
    if (outcome === "nudge") {
      await deps.api.sendMessage(chatId, nudgeMessage(), {
        message_thread_id: message.is_topic_message ? message.message_thread_id : undefined,
        reply_to_message_id: message.message_id,
      });
    }
  }
  return "message_seen";
}
