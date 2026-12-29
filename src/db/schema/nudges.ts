import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createdAt, id, updatedAt } from "./common";
import { userProfiles } from "./users";

/**
 * One row per nudge (re-engagement push or email) the autopilot or an admin
 * decided to send. See src/lib/nudges/. Created by drizzle/manual/0021_nudges.sql.
 *
 * Manual sends are queued here (status QUEUED, content in `content`) and
 * drained by POST /api/cron/nudges. Autopilot rows are written as SENDING just
 * before the send and finished as SENT / FAILED.
 *
 * Outcomes feed the autopilot's learning: `clicked_at` from the tracked link
 * (/api/nudges/c/<id>), `came_back_at` when the student was seen within 48h,
 * `unsubscribed_at` when they turned reminders off or unsubscribed within 48h.
 */
export const nudgeSends = pgTable(
  "nudge_sends",
  {
    id: id(),
    profileId: text("profile_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    /** Template key from src/lib/nudges/templates.ts, or "custom". */
    templateKey: text("template_key").notNull(),
    /** Copy variant id (a, b, c). Null until a queued row is rendered. */
    variant: text("variant"),
    /** push | email */
    channel: text("channel").notNull(),
    /** autopilot | manual | test | member (a study reminder they asked for) */
    source: text("source").notNull(),
    /** Groups the rows of one manual send. */
    batchId: text("batch_id"),
    /** SCHEDULED (due at local_date + send_hour, see src/lib/nudges/study-plan.ts) | QUEUED | SENDING | SENT | SKIPPED | FAILED */
    status: text("status").notNull(),
    /** YYYY-MM-DD in Asia/Kolkata; part of the one-per-day unique index. */
    localDate: text("local_date").notNull(),
    title: text("title"),
    body: text("body"),
    url: text("url"),
    /** Manual send content (custom text) or the rendered email, for the record. */
    content: jsonb("content").$type<Record<string, unknown>>(),
    error: text("error"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    clickedAt: timestamp("clicked_at", { withTimezone: true }),
    cameBackAt: timestamp("came_back_at", { withTimezone: true }),
    unsubscribedAt: timestamp("unsubscribed_at", { withTimezone: true }),
    /** IST hour (0-23) the send went out, for send-time learning. */
    sendHour: integer("send_hour"),
    createdAt,
    updatedAt,
  },
  (t) => [
    uniqueIndex("nudge_sends_profile_template_channel_date_idx").on(t.profileId, t.templateKey, t.channel, t.localDate),
    index("nudge_sends_profile_created_idx").on(t.profileId, t.createdAt),
    index("nudge_sends_template_sent_idx").on(t.templateKey, t.sentAt),
    index("nudge_sends_status_created_idx").on(t.status, t.createdAt),
    index("nudge_sends_batch_idx").on(t.batchId),
  ]
);

export type NudgeSend = typeof nudgeSends.$inferSelect;
export type NewNudgeSend = typeof nudgeSends.$inferInsert;
