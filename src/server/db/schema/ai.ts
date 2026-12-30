import { boolean, doublePrecision, index, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { createdAt, id, updatedAt } from "./common";
import { userProfiles } from "./users";

export const aiConversations = pgTable(
  "ai_conversations",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    mode: text("mode").default("campus").notNull(),
    title: text("title"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt,
    updatedAt,
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
  },
  (table) => [index("ai_conversations_user_updated_idx").on(table.userId, table.updatedAt)]
);

export const aiMessages = pgTable(
  "ai_messages",
  {
    id: id(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => aiConversations.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    content: text("content").notNull(),
    model: text("model"),
    inputTokens: integer("input_tokens").default(0),
    outputTokens: integer("output_tokens").default(0),
    toolCalls: jsonb("tool_calls").$type<Array<Record<string, unknown>>>().default([]),
    sourceIds: jsonb("source_ids").$type<Array<string>>().default([]),
    createdAt,
  },
  (table) => [index("ai_messages_conversation_created_idx").on(table.conversationId, table.createdAt)]
);

export const aiUsageEvents = pgTable(
  "ai_usage_events",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id"),
    requestType: text("request_type").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").default(0).notNull(),
    outputTokens: integer("output_tokens").default(0).notNull(),
    toolCount: integer("tool_count").default(0).notNull(),
    latencyMs: integer("latency_ms"),
    createdAt,
  },
  (table) => [index("ai_usage_user_created_idx").on(table.userId, table.createdAt)]
);

export const aiFeedback = pgTable(
  "ai_feedback",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    messageId: text("message_id")
      .notNull()
      .references(() => aiMessages.id, { onDelete: "cascade" }),
    rating: text("rating").notNull(),
    reason: text("reason"),
    createdAt,
  },
  (table) => [index("ai_feedback_message_idx").on(table.messageId)]
);

export type AiConversation = typeof aiConversations.$inferSelect;
export type NewAiConversation = typeof aiConversations.$inferInsert;
export type AiMessage = typeof aiMessages.$inferSelect;
export type NewAiMessage = typeof aiMessages.$inferInsert;

/**
 * Everything Loopy (the AI buddy, src/lib/ai-buddy) did or decided not to do.
 * Partial unique indexes in drizzle/manual/0022_ai_buddy.sql keep it to one
 * welcome per member and one comment per post.
 */
export const aiBuddyActions = pgTable(
  "ai_buddy_actions",
  {
    id: id(),
    /** WELCOME | POST_COMMENT | CHAT_REPLY | TELEGRAM_REPLY | SAFETY_DM | ADMIN_TEST */
    kind: text("kind").notNull(),
    /** DONE | SKIPPED | FAILED */
    status: text("status").default("DONE").notNull(),
    targetUserId: text("target_user_id").references(() => userProfiles.id, { onDelete: "cascade" }),
    refId: text("ref_id"),
    refUrl: text("ref_url"),
    inputPreview: text("input_preview"),
    outputPreview: text("output_preview"),
    detail: text("detail"),
    inputTokens: integer("input_tokens").default(0).notNull(),
    outputTokens: integer("output_tokens").default(0).notNull(),
    costUsd: doublePrecision("cost_usd").default(0).notNull(),
    /** Which provider and model wrote the text (null for fixed replies and skips). */
    provider: text("provider"),
    model: text("model"),
    /** The AI persona that acted (username: loopy, byte, scout, chai, dot). */
    persona: text("persona"),
    /** Post the action belongs to; per-thread AI caps are read from this. */
    threadId: text("thread_id"),
    /** One id per chain of AI actions; depth 0 is an AI post, 1 an AI reply to it, and so on. */
    chainId: text("chain_id"),
    depth: integer("depth").default(0).notNull(),
    /** True when an AI replied to another AI. */
    aiToAi: boolean("ai_to_ai").default(false).notNull(),
    createdAt,
  },
  (table) => [
    index("ai_buddy_actions_created_idx").on(table.createdAt),
    index("ai_buddy_actions_thread_created_idx").on(table.threadId, table.createdAt),
    index("ai_buddy_actions_persona_created_idx").on(table.persona, table.createdAt),
    index("ai_buddy_actions_kind_created_idx").on(table.kind, table.createdAt),
    index("ai_buddy_actions_target_created_idx").on(table.targetUserId, table.createdAt),
  ]
);

/** Model tokens and cost per IST day ("YYYY-MM-DD"), checked against AI_BUDDY_DAILY_USD. */
export const aiBuddyUsageDaily = pgTable("ai_buddy_usage_daily", {
  day: text("day").primaryKey(),
  calls: integer("calls").default(0).notNull(),
  inputTokens: integer("input_tokens").default(0).notNull(),
  outputTokens: integer("output_tokens").default(0).notNull(),
  cacheReadTokens: integer("cache_read_tokens").default(0).notNull(),
  cacheWriteTokens: integer("cache_write_tokens").default(0).notNull(),
  costUsd: doublePrecision("cost_usd").default(0).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type AiBuddyAction = typeof aiBuddyActions.$inferSelect;
export type NewAiBuddyAction = typeof aiBuddyActions.$inferInsert;

/** One row per model call Loopy made, for success rate and latency per provider/model. */
export const aiBuddyModelCalls = pgTable(
  "ai_buddy_model_calls",
  {
    id: id(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    ok: boolean("ok").notNull(),
    reason: text("reason"),
    latencyMs: integer("latency_ms").default(0).notNull(),
    costUsd: doublePrecision("cost_usd").default(0).notNull(),
    createdAt,
  },
  (table) => [index("ai_buddy_model_calls_created_idx").on(table.createdAt)]
);
