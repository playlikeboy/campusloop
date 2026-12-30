import { boolean, index, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { createdAt, id } from "./common";
import { userProfiles } from "./users";

/**
 * Every admin action: who did it, to what, the state before and after, and why.
 * Written only through src/server/admin/audit.ts. Created by
 * drizzle/manual/0023_admin_console.sql.
 */
export const adminAuditLog = pgTable(
  "admin_audit_log",
  {
    id: id(),
    adminId: text("admin_id").references(() => userProfiles.id, { onDelete: "set null" }),
    adminUsername: text("admin_username"),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id"),
    targetLabel: text("target_label"),
    before: jsonb("before").$type<Record<string, unknown> | null>(),
    after: jsonb("after").$type<Record<string, unknown> | null>(),
    reason: text("reason"),
    createdAt,
  },
  (table) => [
    index("admin_audit_log_created_idx").on(table.createdAt),
    index("admin_audit_log_target_idx").on(table.targetType, table.targetId, table.createdAt),
    index("admin_audit_log_admin_idx").on(table.adminId, table.createdAt),
    index("admin_audit_log_action_idx").on(table.action, table.createdAt),
  ]
);

/**
 * Timed suspensions and the shadow limit. user_profiles.status stays the one
 * ACTIVE / SUSPENDED / BANNED flag; this row only adds "until when" and
 * "hold this member's new posts for review". Read by src/server/auth/user-sanctions.ts.
 */
export const userSanctions = pgTable("user_sanctions", {
  profileId: text("profile_id")
    .primaryKey()
    .references(() => userProfiles.id, { onDelete: "cascade" }),
  suspendedUntil: timestamp("suspended_until", { withTimezone: true }),
  shadowLimited: boolean("shadow_limited").default(false).notNull(),
  reason: text("reason"),
  updatedBy: text("updated_by").references(() => userProfiles.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type AdminAuditRow = typeof adminAuditLog.$inferSelect;
export type UserSanction = typeof userSanctions.$inferSelect;
