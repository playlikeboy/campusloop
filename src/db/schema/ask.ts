import { boolean, index, integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createdAt, id, updatedAt } from "./common";
import { posts } from "./posts";
import { userProfiles } from "./users";

/**
 * Anonymous questions sent to a student's public `/ask/<username>` link.
 *
 * `sender_hash` is a salted HMAC of the sender's IP and user agent. It exists
 * only for rate limiting and for the owner's "block this sender" button. It is
 * never shown to anyone and cannot be turned back into an IP.
 *
 * status: RECEIVED (in the inbox), ANSWERED, HIDDEN (by the owner or by the
 * safety filter, see risk_score), REPORTED (sent to the admin reports queue).
 */
export const askMessages = pgTable(
  "ask_messages",
  {
    id: id(),
    recipientId: text("recipient_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    promptId: text("prompt_id").notNull(),
    status: text("status").$type<AskMessageStatus>().default("RECEIVED").notNull(),
    riskScore: integer("risk_score").default(0).notNull(),
    answer: text("answer"),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    answerPostId: text("answer_post_id").references(() => posts.id, { onDelete: "set null" }),
    senderHash: text("sender_hash").notNull(),
    createdAt,
  },
  (table) => [
    index("ask_messages_recipient_created_idx").on(table.recipientId, table.createdAt),
    index("ask_messages_sender_created_idx").on(table.senderHash, table.createdAt),
    index("ask_messages_status_idx").on(table.status),
  ]
);

/** One row per student who has opened their ask inbox. No row means the link is off. */
export const askSettings = pgTable("ask_settings", {
  profileId: text("profile_id")
    .primaryKey()
    .references(() => userProfiles.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").default(true).notNull(),
  promptId: text("prompt_id").default("anon").notNull(),
  createdAt,
  updatedAt,
});

/** Senders a student has blocked from their ask link, by sender hash. */
export const askBlocks = pgTable(
  "ask_blocks",
  {
    id: id(),
    recipientId: text("recipient_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    senderHash: text("sender_hash").notNull(),
    createdAt,
  },
  (table) => [uniqueIndex("ask_blocks_recipient_sender_uq").on(table.recipientId, table.senderHash)]
);

export type AskMessageStatus = "RECEIVED" | "ANSWERED" | "HIDDEN" | "REPORTED";
export type AskMessage = typeof askMessages.$inferSelect;
export type NewAskMessage = typeof askMessages.$inferInsert;
export type AskSettings = typeof askSettings.$inferSelect;
export type AskBlock = typeof askBlocks.$inferSelect;
