import "server-only";

import { randomUUID } from "node:crypto";
import { adminAuditLog } from "@/server/db/schema/admin";
import type { getDb } from "@/server/db";
import { buildAuditRow, type AuditActor, type AuditInput } from "./audit-core";

export * from "./audit-core";

type Db = ReturnType<typeof getDb>;

/**
 * Write one row to admin_audit_log. Called by every admin server action and
 * route after the change succeeds. A failed write is logged, never thrown:
 * the change has already happened and the admin needs to see its result.
 */
export async function recordAdminAction(db: Db, actor: AuditActor, input: AuditInput): Promise<void> {
  const row = buildAuditRow(actor, input);
  try {
    await db.insert(adminAuditLog).values({ id: randomUUID(), ...row });
  } catch (error) {
    // No PII here: only the action name and target id.
    console.error(`[admin audit] failed to record ${row.action} on ${row.targetType}:${row.targetId}`, error);
  }
}
