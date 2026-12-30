/**
 * Linked accounts and Telegram rewards, backed by Neon + Redis.
 * The webhook handler calls this through the TelegramMembers interface.
 */

import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/server/db";
import { telegramGroupJoins, telegramLinks, telegramLinkTokens, userProfiles } from "@/server/db/schema";
import { getRedis } from "@/server/platform/redis";
import { invalidateProfileCache } from "@/server/platform/server-cache";
import { logAdminEvent } from "./admin-log";
import type { TelegramApi } from "./api";
import { TELEGRAM_GROUP_CHAT_ID } from "./config";
import type { LinkedAccount, LinkResult, TelegramMembers } from "./handler";
import {
  awardTelegramPoints,
  groupJoinRewardedAt,
  reverseGroupJoin,
  telegramLeaderboard,
  telegramPointsSince,
} from "./points";
import {
  countsForHelpful,
  dailyActiveVerdict,
  normaliseForRepeat,
  shouldReverseGroupJoin,
  TG_HELPFUL_MIN_REACTIONS,
  TG_HELPFUL_THREADS,
  utcDayStart,
} from "./rewards";
import { hashLinkToken, tokenState } from "./tokens";
import type { TgChatMemberUpdated, TgMessage, TgMessageReactionUpdated, TgUser } from "./types";

const HELPFUL_TTL_SEC = 7 * 86400;
const NUDGE_TTL_SEC = 7 * 86400;

async function hashText(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normaliseForRepeat(text)));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function accountFor(telegramUserId: number): Promise<LinkedAccount | null> {
  const [row] = await getDb()
    .select({
      profileId: telegramLinks.profileId,
      username: userProfiles.username,
      displayName: userProfiles.displayName,
      points: userProfiles.points,
      linkedAt: telegramLinks.linkedAt,
      inGroup: telegramLinks.inGroup,
      dmAlerts: telegramLinks.dmAlerts,
      groupInviteLink: telegramLinks.groupInviteLink,
      lastMessageHash: telegramLinks.lastMessageHash,
      telegramUserId: telegramLinks.telegramUserId,
    })
    .from(telegramLinks)
    .innerJoin(userProfiles, eq(userProfiles.id, telegramLinks.profileId))
    .where(eq(telegramLinks.telegramUserId, telegramUserId))
    .limit(1);
  return row ? { ...row, points: Number(row.points ?? 0) } : null;
}

export function createServerTelegramMembers(api: TelegramApi, groupChatId = TELEGRAM_GROUP_CHAT_ID): TelegramMembers {
  async function rewardGroupJoinIfMember(account: LinkedAccount): Promise<void> {
    const member = await api.getChatMember(groupChatId, account.telegramUserId);
    const inGroup = Boolean(member && ["member", "administrator", "creator"].includes(member.status)) ||
      Boolean(member?.status === "restricted" && member.is_member);
    await getDb().update(telegramLinks).set({ inGroup }).where(eq(telegramLinks.telegramUserId, account.telegramUserId));
    if (inGroup) await awardTelegramPoints(account.profileId, "tg_group_join", account.profileId);
  }

  /** +25 to whoever brought this Telegram user into the group, once per invited user. */
  async function rewardInviterOf(telegramUserId: number, invitedProfileId: string): Promise<void> {
    const join = await getDb().query.telegramGroupJoins.findFirst({
      where: eq(telegramGroupJoins.telegramUserId, telegramUserId),
    });
    if (!join?.inviterProfileId || join.inviterProfileId === invitedProfileId) return;
    await awardTelegramPoints(join.inviterProfileId, "tg_invite", `tg:${telegramUserId}`);
  }

  return {
    findByTelegramId: accountFor,

    async linkWithToken(token: string, user: TgUser, { move }: { move: boolean }): Promise<LinkResult> {
      const db = getDb();
      const tokenHash = await hashLinkToken(token);
      const row = await db.query.telegramLinkTokens.findFirst({ where: eq(telegramLinkTokens.tokenHash, tokenHash) });
      const state = tokenState(row);
      if (state !== "ok" || !row) return { status: state === "ok" ? "missing" : state };

      const existing = await db.query.telegramLinks.findFirst({ where: eq(telegramLinks.telegramUserId, user.id) });
      if (existing && existing.profileId === row.profileId) {
        await db.update(telegramLinkTokens).set({ usedAt: new Date() }).where(eq(telegramLinkTokens.tokenHash, tokenHash));
        const account = await accountFor(user.id);
        return account ? { status: "linked", account, alreadyLinked: true } : { status: "missing" };
      }
      if (existing && !move) {
        const other = await db.query.userProfiles.findFirst({
          where: eq(userProfiles.id, existing.profileId),
          columns: { username: true },
        });
        return { status: "confirm_move", currentUsername: other?.username ?? "another account" };
      }

      // Single use: claim the token first so two taps cannot both link.
      const claimed = await db
        .update(telegramLinkTokens)
        .set({ usedAt: new Date() })
        .where(and(eq(telegramLinkTokens.tokenHash, tokenHash), isNull(telegramLinkTokens.usedAt)))
        .returning({ profileId: telegramLinkTokens.profileId });
      if (claimed.length === 0) return { status: "used" };

      // One Telegram account per profile and one profile per Telegram account.
      await db.delete(telegramLinks).where(eq(telegramLinks.telegramUserId, user.id));
      await db.delete(telegramLinks).where(eq(telegramLinks.profileId, row.profileId));
      await db.insert(telegramLinks).values({
        profileId: row.profileId,
        telegramUserId: user.id,
        telegramUsername: user.username ?? null,
        firstName: user.first_name?.slice(0, 64) ?? null,
      });

      const account = await accountFor(user.id);
      if (!account) return { status: "missing" };

      const profile = await db.query.userProfiles.findFirst({
        where: eq(userProfiles.id, row.profileId),
        columns: { userId: true },
      });
      const linkPoints = await awardTelegramPoints(row.profileId, "tg_link", row.profileId);
      await rewardGroupJoinIfMember(account);
      await rewardInviterOf(user.id, row.profileId);
      if (profile?.userId) invalidateProfileCache(profile.userId);
      logAdminEvent({ type: "tg_link", profileId: row.profileId, telegramUsername: user.username ?? null });
      return { status: "linked", account: (await accountFor(user.id)) ?? account, pointsAwarded: linkPoints };
    },

    async unlink(telegramUserId: number): Promise<boolean> {
      const removed = await getDb()
        .delete(telegramLinks)
        .where(eq(telegramLinks.telegramUserId, telegramUserId))
        .returning({ id: telegramLinks.id });
      return removed.length > 0;
    },

    async pointsSummary(account: LinkedAccount) {
      const today = await telegramPointsSince(account.profileId, utcDayStart());
      const week = await telegramPointsSince(account.profileId, new Date(Date.now() - 7 * 86400000));
      return { total: account.points, telegramToday: today, telegramWeek: week };
    },

    leaderboard: () => telegramLeaderboard(),

    async personalInviteLink(account: LinkedAccount): Promise<string | null> {
      if (account.groupInviteLink) return account.groupInviteLink;
      const created = await api.call<{ invite_link: string }>("createChatInviteLink", {
        chat_id: groupChatId,
        name: account.username.slice(0, 32),
        creates_join_request: false,
      });
      if (!created?.invite_link) return null;
      await getDb()
        .update(telegramLinks)
        .set({ groupInviteLink: created.invite_link })
        .where(eq(telegramLinks.telegramUserId, account.telegramUserId));
      return created.invite_link;
    },

    async onJoin(update: TgChatMemberUpdated): Promise<void> {
      const user = update.new_chat_member.user;
      const link = update.invite_link?.invite_link ?? null;
      let inviterProfileId: string | null = null;
      if (link) {
        const owner = await getDb().query.telegramLinks.findFirst({
          where: eq(telegramLinks.groupInviteLink, link),
          columns: { profileId: true },
        });
        inviterProfileId = owner?.profileId ?? null;
      }
      await getDb()
        .insert(telegramGroupJoins)
        .values({ telegramUserId: user.id, inviteLink: link, inviterProfileId })
        .onConflictDoNothing();
      const account = await accountFor(user.id);
      if (account) {
        await getDb().update(telegramLinks).set({ inGroup: true }).where(eq(telegramLinks.telegramUserId, user.id));
        await awardTelegramPoints(account.profileId, "tg_group_join", account.profileId);
        await rewardInviterOf(user.id, account.profileId);
      }
    },

    async onLeave(update: TgChatMemberUpdated): Promise<void> {
      const account = await accountFor(update.new_chat_member.user.id);
      if (!account) return;
      await getDb().update(telegramLinks).set({ inGroup: false }).where(eq(telegramLinks.telegramUserId, account.telegramUserId));
      const rewarded = await groupJoinRewardedAt(account.profileId);
      if (rewarded && !rewarded.reversed && shouldReverseGroupJoin(rewarded.at, new Date(update.date * 1000))) {
        await reverseGroupJoin(account.profileId);
      }
    },

    async onGroupMessage(message: TgMessage): Promise<"nudge" | "rewarded" | "none"> {
      const from = message.from;
      if (!from) return "none";
      const account = await accountFor(from.id);
      const redis = getRedis();
      if (!account) {
        // Unlinked members earn nothing; remind them at most once a week.
        if (!redis) return "none";
        const first = await redis.set(`tg:nudge:${from.id}`, 1, { nx: true, ex: NUDGE_TTL_SEC }).catch(() => null);
        return first === "OK" ? "nudge" : "none";
      }

      const text = message.text ?? message.caption ?? "";
      const verdict = dailyActiveVerdict(text, null);
      const hash = text ? await hashText(text) : null;
      const repeat = Boolean(hash && account.lastMessageHash === hash);
      if (hash) {
        await getDb().update(telegramLinks).set({ lastMessageHash: hash }).where(eq(telegramLinks.telegramUserId, from.id));
      }

      // Helpful-post candidates: remembered for reactions over the next 7 days.
      const thread = message.is_topic_message ? message.message_thread_id : undefined;
      if (redis && thread && TG_HELPFUL_THREADS.has(thread) && verdict === "ok" && !repeat) {
        await redis
          .set(
            `tg:helpful:${message.chat.id}:${message.message_id}`,
            JSON.stringify({ profileId: account.profileId, tgId: from.id, linkedAt: account.linkedAt }),
            { ex: HELPFUL_TTL_SEC }
          )
          .catch(() => null);
      }

      if (verdict !== "ok" || repeat) return "none";
      const day = utcDayStart().toISOString().slice(0, 10);
      const got = await awardTelegramPoints(account.profileId, "tg_daily_active", `${account.profileId}:${day}`);
      return got > 0 ? "rewarded" : "none";
    },

    async onReaction(update: TgMessageReactionUpdated): Promise<void> {
      const redis = getRedis();
      const reactor = update.user?.id;
      if (!redis || !reactor || update.new_reaction.length === 0) return;
      const key = `tg:helpful:${update.chat.id}:${update.message_id}`;
      const raw = await redis.get<string | { profileId: string; tgId: number; linkedAt: string }>(key).catch(() => null);
      if (!raw) return;
      const author = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (!countsForHelpful({ reactorId: reactor, authorTelegramId: author.tgId, authorLinkedAt: new Date(author.linkedAt) })) return;
      const setKey = `${key}:reactors`;
      await redis.sadd(setKey, String(reactor));
      await redis.expire(setKey, HELPFUL_TTL_SEC);
      const n = await redis.scard(setKey);
      if (n >= TG_HELPFUL_MIN_REACTIONS) {
        await awardTelegramPoints(author.profileId, "tg_helpful", `${update.chat.id}:${update.message_id}`);
      }
    },
  };
}
