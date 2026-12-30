import { bigint, boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createdAt, id } from "./common";
import { userProfiles } from "./users";

/**
 * One CampusLoop profile <-> one Telegram account (@campusloopbot).
 * See drizzle/manual/0020_telegram.sql.
 */
export const telegramLinks = pgTable(
  "telegram_links",
  {
    id: id(),
    profileId: text("profile_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    telegramUserId: bigint("telegram_user_id", { mode: "number" }).notNull(),
    telegramUsername: text("telegram_username"),
    firstName: text("first_name"),
    linkedAt: timestamp("linked_at", { withTimezone: true }).defaultNow().notNull(),
    dmAlerts: boolean("dm_alerts").default(true).notNull(),
    inGroup: boolean("in_group").default(false).notNull(),
    /** Personal t.me/+... link for this member, from createChatInviteLink. */
    groupInviteLink: text("group_invite_link"),
    /** sha-256 of the last group message, to refuse repeats. */
    lastMessageHash: text("last_message_hash"),
    lastRewardAt: timestamp("last_reward_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("telegram_links_profile_idx").on(table.profileId),
    uniqueIndex("telegram_links_tg_user_idx").on(table.telegramUserId),
    index("telegram_links_invite_link_idx").on(table.groupInviteLink),
  ]
);

/** One-time "Connect Telegram" tokens. Only the sha-256 hash is stored. */
export const telegramLinkTokens = pgTable(
  "telegram_link_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    profileId: text("profile_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt,
  },
  (table) => [index("telegram_link_tokens_profile_idx").on(table.profileId)]
);

/**
 * Ledger of Loop Points earned on Telegram. The points themselves are credited
 * through awardPoints (user_profiles.points); this table holds the reason codes,
 * enforces one-time rewards (unique reason + ref) and backs caps and the leaderboard.
 */
export const telegramPointEvents = pgTable(
  "telegram_point_events",
  {
    id: id(),
    profileId: text("profile_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    points: integer("points").notNull(),
    /** What the reward is for (message id, invited user id, profile id for one-time rewards). */
    ref: text("ref").notNull(),
    createdAt,
  },
  (table) => [
    uniqueIndex("telegram_point_events_reason_ref_idx").on(table.reason, table.ref),
    index("telegram_point_events_profile_created_idx").on(table.profileId, table.createdAt),
    index("telegram_point_events_created_idx").on(table.createdAt),
  ]
);

/** Who joined the group, when, and through whose personal invite link. */
export const telegramGroupJoins = pgTable("telegram_group_joins", {
  telegramUserId: bigint("telegram_user_id", { mode: "number" }).primaryKey(),
  joinedAt: timestamp("joined_at", { withTimezone: true }).defaultNow().notNull(),
  inviteLink: text("invite_link"),
  inviterProfileId: text("inviter_profile_id").references(() => userProfiles.id, { onDelete: "set null" }),
});

export type TelegramLink = typeof telegramLinks.$inferSelect;

/**
 * One scheduled official poll run on one platform (Telegram group or app feed)
 * and its results. bank_id points at src/server/polls/bank.ts.
 */
export const pollResults = pgTable(
  "poll_results",
  {
    id: id(),
    bankId: text("bank_id").notNull(),
    kind: text("kind").notNull(),
    platform: text("platform").$type<"telegram" | "app">().notNull(),
    /** IST hour it was posted, for the posting-time learner. */
    hourIst: integer("hour_ist").notNull(),
    telegramPollId: text("telegram_poll_id"),
    telegramChatId: bigint("telegram_chat_id", { mode: "number" }),
    telegramMessageId: integer("telegram_message_id"),
    telegramThreadId: integer("telegram_thread_id"),
    postId: text("post_id"),
    /** Option text -> votes, in bank order. */
    optionCounts: jsonb("option_counts").$type<Array<{ text: string; votes: number }>>().notNull(),
    totalVoters: integer("total_voters").default(0).notNull(),
    postedAt: timestamp("posted_at", { withTimezone: true }).defaultNow().notNull(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    resultPostedAt: timestamp("result_posted_at", { withTimezone: true }),
  },
  (table) => [
    index("poll_results_bank_idx").on(table.bankId),
    index("poll_results_platform_posted_idx").on(table.platform, table.postedAt),
    uniqueIndex("poll_results_tg_poll_idx").on(table.telegramPollId),
  ]
);

export type PollResult = typeof pollResults.$inferSelect;
