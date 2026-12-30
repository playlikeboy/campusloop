"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { comments, posts, reports } from "@/server/db/schema";
import { type AdminAction, recordAdminAction } from "@/server/admin/audit";
import { assertAdminRateLimit } from "@/server/admin/rate-limit";
import { createNotification } from "@/server/notifications/notifications";
import { requireAdminProfile } from "@/app/admin/_lib/guard";

/**
 * Bulk moderation over posts, comments and confessions. Keys are
 * "post:<id>" or "comment:<id>", at most 50 per call. Hide and delete are soft
 * (status HIDDEN / DELETED) so restore can undo them; both also resolve the
 * item's open reports. Warn sends the author a notification without telling
 * the admin who wrote an anonymous item. Every item gets its own audit row.
 */

export type BulkOp = "hide" | "delete" | "restore" | "warn";
export type BulkResult = { ok: true; message: string; done: number } | { ok: false; error: string };

const KEY_RE = /^(post|comment):([A-Za-z0-9_-]{1,64})$/;
const MAX = 50;

const ACTION: Record<BulkOp, AdminAction> = {
  hide: "CONTENT_HIDE",
  delete: "CONTENT_DELETE",
  restore: "CONTENT_RESTORE",
  warn: "CONTENT_WARN_AUTHOR",
};

export async function bulkModerate(keys: string[], op: BulkOp, reason?: string): Promise<BulkResult> {
  try {
    const { db, profile: admin } = await requireAdminProfile();
    if (!["hide", "delete", "restore", "warn"].includes(op)) throw new Error("Unknown action");
    if (!Array.isArray(keys) || keys.length === 0) throw new Error("Select at least one item");
    if (keys.length > MAX) throw new Error(`Select at most ${MAX} items at a time`);
    const parsed = keys.map((k) => KEY_RE.exec(String(k))).filter((m): m is RegExpExecArray => Boolean(m));
    if (parsed.length !== keys.length) throw new Error("Invalid item");
    const why = typeof reason === "string" ? reason.trim().slice(0, 300) : "";
    if ((op === "warn" || op === "delete") && why.length < 3) throw new Error("Add a short reason; the author sees it on a warning.");
    assertAdminRateLimit(admin.id, "bulk");

    const postIds = parsed.filter((m) => m[1] === "post").map((m) => m[2]);
    const commentIds = parsed.filter((m) => m[1] === "comment").map((m) => m[2]);

    const [postRows, commentRows] = await Promise.all([
      postIds.length
        ? db.select({ id: posts.id, status: posts.status, authorId: posts.authorId, body: posts.body, type: posts.type }).from(posts).where(inArray(posts.id, postIds))
        : Promise.resolve([]),
      commentIds.length
        ? db.select({ id: comments.id, status: comments.status, authorId: comments.authorId, body: comments.body, postId: comments.postId }).from(comments).where(inArray(comments.id, commentIds))
        : Promise.resolve([]),
    ]);

    const next = op === "hide" ? "HIDDEN" : op === "delete" ? "DELETED" : op === "restore" ? "PUBLISHED" : null;
    let done = 0;

    for (const p of postRows) {
      if (next && p.status !== next) await db.update(posts).set({ status: next }).where(eq(posts.id, p.id));
      if (op === "hide" || op === "delete") await resolveReports(db, "POST", p.id);
      if (op === "warn" && p.authorId) await warn(admin.id, p.authorId, why, p.type === "CONFESSION" ? "confession" : "post");
      await recordAdminAction(db, admin, {
        action: ACTION[op],
        targetType: "POST",
        targetId: p.id,
        targetLabel: p.body.slice(0, 80),
        before: next ? { status: p.status } : null,
        after: next ? { status: next } : { warned: Boolean(p.authorId) },
        reason: why || null,
      });
      done++;
    }
    for (const c of commentRows) {
      if (next && c.status !== next) await db.update(comments).set({ status: next }).where(eq(comments.id, c.id));
      if (op === "hide" || op === "delete") await resolveReports(db, "COMMENT", c.id);
      if (op === "warn" && c.authorId) await warn(admin.id, c.authorId, why, "comment");
      await recordAdminAction(db, admin, {
        action: ACTION[op],
        targetType: "COMMENT",
        targetId: c.id,
        targetLabel: c.body.slice(0, 80),
        before: next ? { status: c.status } : null,
        after: next ? { status: next } : { warned: Boolean(c.authorId) },
        reason: why || null,
      });
      done++;
    }

    revalidatePath("/admin/moderation");
    revalidatePath("/admin/reports");
    const verb = { hide: "Hidden", delete: "Deleted", restore: "Restored", warn: "Warned the author of" }[op];
    return { ok: true, done, message: `${verb} ${done} item${done === 1 ? "" : "s"}` };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Something went wrong" };
  }
}

type Db = Awaited<ReturnType<typeof requireAdminProfile>>["db"];

async function resolveReports(db: Db, type: "POST" | "COMMENT", id: string) {
  await db
    .update(reports)
    .set({ status: "RESOLVED", updatedAt: new Date() })
    .where(and(eq(reports.targetType, type), eq(reports.targetId, id), eq(reports.status, "OPEN")));
}

async function warn(adminId: string, authorId: string, reason: string, what: string) {
  await createNotification({
    userId: authorId,
    actorId: adminId,
    type: "REMINDER",
    referenceId: "/terms",
    previewText: `A moderator reviewed your ${what}: ${reason}. Please follow the community rules.`,
  });
}
