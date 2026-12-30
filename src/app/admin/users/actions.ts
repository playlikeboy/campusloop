"use server";

import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { articles, comments, emailUnsubscribes, institutions, posts, userProfiles } from "@/server/db/schema";
import { userSanctions } from "@/server/db/schema/admin";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { type AdminAction, recordAdminAction } from "@/server/admin/audit";
import { type AdminLimitBucket, assertAdminRateLimit } from "@/server/admin/rate-limit";
import { sendEmail } from "@/server/platform/email";
import { createNotification } from "@/server/notifications/notifications";
import { creditInviteSafely } from "@/server/referrals/credit";
import { invalidateProfileCache } from "@/server/platform/server-cache";
import { requireAdminProfile } from "@/app/admin/_lib/guard";

/**
 * Admin actions on one member. Every action:
 *   1. re-checks the ADMIN role on the server (requireAdminProfile),
 *   2. validates its input,
 *   3. rate-limits destructive work per admin,
 *   4. writes before/after to admin_audit_log.
 * Results are returned, not thrown, so the reason reaches the admin in prod.
 */

export type ActionResult = { ok: true; message: string } | { ok: false; error: string };

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function fail(error: unknown): ActionResult {
  return { ok: false, error: error instanceof Error ? error.message : "Something went wrong" };
}

function cleanReason(reason: unknown, required = false): string | null {
  const r = typeof reason === "string" ? reason.trim().slice(0, 500) : "";
  if (required && r.length < 3) throw new Error("Add a short reason (at least 3 characters).");
  return r || null;
}

async function loadTarget(profileId: string) {
  if (typeof profileId !== "string" || !ID_RE.test(profileId)) throw new Error("Invalid member id");
  const { db, profile: admin } = await requireAdminProfile();
  const target = await db.query.userProfiles.findFirst({ where: eq(userProfiles.id, profileId) });
  if (!target) throw new Error("Member not found");
  return { db, admin, target };
}

type Ctx = Awaited<ReturnType<typeof loadTarget>>;

async function run(
  profileId: string,
  opts: { action: AdminAction; bucket?: AdminLimitBucket; selfAllowed?: boolean; reason?: string | null },
  body: (ctx: Ctx) => Promise<{ before: Record<string, unknown> | null; after: Record<string, unknown> | null; message: string }>
): Promise<ActionResult> {
  try {
    const ctx = await loadTarget(profileId);
    if (!opts.selfAllowed && ctx.target.id === ctx.admin.id) throw new Error("You can't do that to your own account.");
    if (opts.bucket) assertAdminRateLimit(ctx.admin.id, opts.bucket);
    const { before, after, message } = await body(ctx);
    await recordAdminAction(ctx.db, ctx.admin, {
      action: opts.action,
      targetType: "USER",
      targetId: ctx.target.id,
      targetLabel: `@${ctx.target.username}`,
      before,
      after,
      reason: opts.reason ?? null,
    });
    invalidateProfileCache(ctx.target.userId);
    revalidatePath("/admin/users");
    revalidatePath(`/admin/users/${ctx.target.id}`);
    return { ok: true, message };
  } catch (error) {
    return fail(error);
  }
}

/* ───────────────────────── Verification and college ───────────────────────── */

export async function setUserVerified(profileId: string, verified: boolean, reason?: string): Promise<ActionResult> {
  return run(profileId, { action: verified ? "USER_VERIFY" : "USER_UNVERIFY", selfAllowed: true, reason: cleanReason(reason) }, async ({ db, target }) => {
    const now = new Date();
    const changed = await db
      .update(userProfiles)
      .set(
        verified
          ? { isCollegeVerified: true, verificationMethod: "admin", verifiedAt: now, updatedAt: now }
          : { isCollegeVerified: false, verificationMethod: null, verifiedAt: null, updatedAt: now }
      )
      .where(and(eq(userProfiles.id, target.id), eq(userProfiles.isCollegeVerified, !verified)))
      .returning({ id: userProfiles.id });
    // Verifying pays the inviter's verification bonus, at most once per member
    // (the referral ledger guards repeats after an unverify and re-verify).
    if (verified && changed.length > 0) await creditInviteSafely(target.id, { verified: true });
    return {
      before: { verified: target.isCollegeVerified, method: target.verificationMethod },
      after: { verified, method: verified ? "admin" : null },
      message: verified ? "Marked verified" : "Verification removed",
    };
  });
}

export async function changeUserCollege(profileId: string, institutionId: string, reason?: string): Promise<ActionResult> {
  return run(profileId, { action: "USER_CHANGE_COLLEGE", bucket: "destructive", selfAllowed: true, reason: cleanReason(reason) }, async ({ db, target }) => {
    if (typeof institutionId !== "string" || !ID_RE.test(institutionId)) throw new Error("Pick a college");
    const inst = await db.query.institutions.findFirst({ where: eq(institutions.id, institutionId), columns: { id: true, name: true } });
    if (!inst) throw new Error("College not found");
    const old = await db.query.institutions.findFirst({ where: eq(institutions.id, target.institutionId), columns: { name: true } });
    await db.update(userProfiles).set({ institutionId: inst.id, updatedAt: new Date() }).where(eq(userProfiles.id, target.id));
    return {
      before: { collegeId: target.institutionId, college: old?.name ?? null },
      after: { collegeId: inst.id, college: inst.name },
      message: `Moved to ${inst.name}`,
    };
  });
}

/* ───────────────────────── Loop Points ───────────────────────── */

export async function adjustUserPoints(profileId: string, amount: number, reason: string): Promise<ActionResult> {
  const r = (() => {
    try {
      return cleanReason(reason, true);
    } catch (e) {
      return e as Error;
    }
  })();
  if (r instanceof Error) return fail(r);
  return run(profileId, { action: "USER_POINTS", bucket: "destructive", selfAllowed: true, reason: r }, async ({ db, target }) => {
    const n = Math.trunc(Number(amount));
    if (!Number.isFinite(n) || n === 0 || Math.abs(n) > 10_000) throw new Error("Enter a whole number between -10000 and 10000, not 0.");
    const [row] = await db
      .update(userProfiles)
      .set({ points: sql`greatest(0, ${userProfiles.points} + ${n})`, updatedAt: new Date() })
      .where(eq(userProfiles.id, target.id))
      .returning({ points: userProfiles.points });
    return {
      before: { points: target.points },
      after: { points: row?.points ?? target.points, change: n },
      message: `${n > 0 ? "Granted" : "Removed"} ${Math.abs(n)} Loop Points`,
    };
  });
}

/* ───────────────────────── Bans, suspensions, shadow limit ───────────────────────── */

const MAX_SUSPEND_DAYS = 365;

/**
 * status = BANNED, or SUSPENDED for `days` (0 = until lifted). Enforced in
 * requireProfile (src/server/auth/user-sanctions.ts); the member's sessions are also
 * revoked so the change bites at once. `hideContent` also takes down
 * everything they published; nothing is deleted, so it can be put back.
 */
export async function sanctionUser(
  profileId: string,
  kind: "ban" | "suspend",
  reason: string,
  days = 0,
  hideContent = false
): Promise<ActionResult> {
  let why: string | null;
  try {
    why = cleanReason(reason, true);
  } catch (e) {
    return fail(e);
  }
  return run(profileId, { action: kind === "ban" ? "USER_BAN" : "USER_SUSPEND", bucket: "destructive", reason: why }, async ({ db, admin, target }) => {
    if (target.role === "ADMIN") throw new Error("Remove the ADMIN role first.");
    if (kind !== "ban" && kind !== "suspend") throw new Error("Unknown action");
    const d = Math.trunc(Number(days) || 0);
    if (d < 0 || d > MAX_SUSPEND_DAYS) throw new Error(`Suspend for 0 to ${MAX_SUSPEND_DAYS} days.`);
    const until = kind === "suspend" && d > 0 ? new Date(Date.now() + d * 86_400_000) : null;
    const before = await currentSanction(db, target.id);
    await db
      .update(userProfiles)
      .set({ status: kind === "ban" ? "BANNED" : "SUSPENDED", updatedAt: new Date() })
      .where(eq(userProfiles.id, target.id));
    await db
      .insert(userSanctions)
      .values({ profileId: target.id, suspendedUntil: until, reason: why, updatedBy: admin.id, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: userSanctions.profileId,
        set: { suspendedUntil: until, reason: why, updatedBy: admin.id, updatedAt: new Date() },
      });
    const revoked = await revokeSessions(target.userId);
    const hidden = kind === "ban" && hideContent === true ? await hideMemberContent(db, target.id) : null;
    return {
      before: { status: target.status, until: before?.suspendedUntil ?? null },
      after: { status: kind === "ban" ? "BANNED" : "SUSPENDED", until: until?.toISOString() ?? null, sessionsRevoked: revoked, hidden },
      message: hidden
        ? `Banned. Hid ${hidden.posts} posts, ${hidden.comments} comments and ${hidden.articles} articles`
        : kind === "ban" ? "Banned" : until ? `Suspended for ${d} day${d === 1 ? "" : "s"}` : "Suspended until lifted",
    };
  });
}

export async function unbanUser(profileId: string, reason?: string): Promise<ActionResult> {
  return run(profileId, { action: "USER_UNBAN", bucket: "destructive", reason: cleanReason(reason) }, async ({ db, target }) => {
    await db.update(userProfiles).set({ status: "ACTIVE", updatedAt: new Date() }).where(eq(userProfiles.id, target.id));
    await db.update(userSanctions).set({ suspendedUntil: null, updatedAt: new Date() }).where(eq(userSanctions.profileId, target.id));
    return { before: { status: target.status }, after: { status: "ACTIVE" }, message: "Access restored" };
  });
}

export async function setShadowLimit(profileId: string, on: boolean, reason?: string): Promise<ActionResult> {
  let why: string | null;
  try {
    why = cleanReason(reason, on);
  } catch (e) {
    return fail(e);
  }
  return run(profileId, { action: on ? "USER_SHADOW_LIMIT" : "USER_SHADOW_UNLIMIT", bucket: "destructive", reason: why }, async ({ db, admin, target }) => {
    const before = await currentSanction(db, target.id);
    await db
      .insert(userSanctions)
      .values({ profileId: target.id, shadowLimited: on, reason: why, updatedBy: admin.id, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: userSanctions.profileId,
        set: { shadowLimited: on, ...(why ? { reason: why } : {}), updatedBy: admin.id, updatedAt: new Date() },
      });
    return {
      before: { shadowLimited: before?.shadowLimited ?? false },
      after: { shadowLimited: on },
      message: on ? "Shadow limit on: new posts wait for review" : "Shadow limit removed",
    };
  });
}

/** Hides every live post and comment and archives every live article of one member. */
async function hideMemberContent(db: Ctx["db"], profileId: string) {
  const now = new Date();
  const [hiddenPosts, hiddenComments, archivedArticles] = await Promise.all([
    db
      .update(posts)
      .set({ status: "HIDDEN", updatedAt: now })
      .where(and(eq(posts.authorId, profileId), inArray(posts.status, ["PUBLISHED", "PENDING_REVIEW"])))
      .returning({ id: posts.id }),
    db
      .update(comments)
      .set({ status: "HIDDEN", updatedAt: now })
      .where(and(eq(comments.authorId, profileId), inArray(comments.status, ["PUBLISHED", "PENDING_REVIEW"])))
      .returning({ id: comments.id }),
    db
      .update(articles)
      .set({ status: "ARCHIVED", updatedAt: now })
      .where(and(eq(articles.authorId, profileId), eq(articles.status, "PUBLISHED")))
      .returning({ id: articles.id }),
  ]);
  return { posts: hiddenPosts.length, comments: hiddenComments.length, articles: archivedArticles.length };
}

async function currentSanction(db: Ctx["db"], profileId: string) {
  const [row] = await db.select().from(userSanctions).where(eq(userSanctions.profileId, profileId)).limit(1);
  return row ?? null;
}

/** Revoke every auth session of a member. Returns how many were revoked, or -1 when the auth service refused. */
async function revokeSessions(authUserId: string): Promise<number> {
  try {
    const user = await hexclaveServerApp.getUser(authUserId);
    if (!user) return 0;
    const sessions = await user.getActiveSessions();
    let n = 0;
    for (const s of sessions) {
      try {
        await user.revokeSession(s.id);
        n++;
      } catch {
        // Keep going: one stale session must not stop the rest.
      }
    }
    return n;
  } catch (error) {
    console.error("[admin] session revoke failed:", error instanceof Error ? error.message : "unknown");
    return -1;
  }
}

export async function forceLogout(profileId: string, reason?: string): Promise<ActionResult> {
  return run(profileId, { action: "USER_FORCE_LOGOUT", bucket: "destructive", reason: cleanReason(reason) }, async ({ target }) => {
    const n = await revokeSessions(target.userId);
    if (n < 0) throw new Error("The sign-in service refused. Try again later.");
    return { before: null, after: { sessionsRevoked: n }, message: n === 0 ? "No active sessions" : `Signed out of ${n} session${n === 1 ? "" : "s"}` };
  });
}

/* ───────────────────────── Profile resets ───────────────────────── */

export async function resetAvatar(profileId: string, reason?: string): Promise<ActionResult> {
  return run(profileId, { action: "USER_RESET_AVATAR", bucket: "destructive", reason: cleanReason(reason) }, async ({ db, target }) => {
    await db.update(userProfiles).set({ avatarUrl: null, updatedAt: new Date() }).where(eq(userProfiles.id, target.id));
    return { before: { avatarUrl: target.avatarUrl }, after: { avatarUrl: null }, message: "Photo removed" };
  });
}

export async function resetDisplayName(profileId: string, reason?: string): Promise<ActionResult> {
  return run(profileId, { action: "USER_RESET_NAME", bucket: "destructive", reason: cleanReason(reason) }, async ({ db, target }) => {
    const name = target.username;
    await db.update(userProfiles).set({ displayName: name, updatedAt: new Date() }).where(eq(userProfiles.id, target.id));
    return { before: { displayName: target.displayName }, after: { displayName: name }, message: `Name reset to ${name}` };
  });
}

/* ───────────────────────── Messages ───────────────────────── */

function cleanMessage(text: unknown, max: number): string {
  const t = typeof text === "string" ? text.replace(/\s+\n/g, "\n").trim() : "";
  if (t.length < 3) throw new Error("Write a message first.");
  if (t.length > max) throw new Error(`Keep it under ${max} characters.`);
  return t;
}

export async function notifyUser(profileId: string, message: string, link?: string): Promise<ActionResult> {
  return run(profileId, { action: "USER_NOTIFY", bucket: "message", selfAllowed: true }, async ({ admin, target }) => {
    const body = cleanMessage(message, 200);
    const url = typeof link === "string" && /^\/[A-Za-z0-9/_\-?=&.%#]*$/.test(link) ? link : "/notifications";
    const ok = await createNotification({ userId: target.id, actorId: admin.id, type: "REMINDER", referenceId: url, previewText: body });
    if (!ok) throw new Error("Not sent: the member has turned these notifications off.");
    return { before: null, after: { message: body, url }, message: "Notification sent" };
  });
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

export async function emailUser(profileId: string, subject: string, message: string): Promise<ActionResult> {
  return run(profileId, { action: "USER_EMAIL", bucket: "message", selfAllowed: true }, async ({ db, target }) => {
    const subj = cleanMessage(subject, 120).replace(/[\r\n]+/g, " ");
    const body = cleanMessage(message, 4000);
    if (!target.email) throw new Error("This member has no email address.");
    const unsub = await db.query.emailUnsubscribes.findFirst({ where: eq(emailUnsubscribes.profileId, target.id), columns: { id: true } });
    if (unsub) throw new Error("This member unsubscribed from email.");
    const html = `<div>${body
      .split(/\n{2,}/)
      .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
      .join("")}<p>The CampusLoop team</p></div>`;
    const res = await sendEmail({
      to: { email: target.email, name: target.displayName },
      subject: subj,
      text: `${body}\n\nThe CampusLoop team`,
      html,
      from: "team@mail.campusloop.space",
      fromName: "CampusLoop",
    });
    if (!res.success) throw new Error(`Email not sent: ${res.error ?? "provider error"}`);
    // The address itself stays out of the audit log; the subject is enough to find it.
    return { before: null, after: { subject: subj, length: body.length }, message: "Email sent" };
  });
}

/* ───────────────────────── Role (kept for the old table) ───────────────────────── */

export async function updateUserRole(profileId: string, role: "STUDENT" | "MODERATOR" | "ADMIN"): Promise<ActionResult> {
  return run(profileId, { action: "USER_ROLE", bucket: "destructive" }, async ({ db, target }) => {
    if (!["STUDENT", "MODERATOR", "ADMIN"].includes(role)) throw new Error("Unknown role");
    await db.update(userProfiles).set({ role, updatedAt: new Date() }).where(eq(userProfiles.id, target.id));
    return { before: { role: target.role }, after: { role }, message: `Role set to ${role.toLowerCase()}` };
  });
}

export async function updateUserStatus(profileId: string, status: "ACTIVE" | "SUSPENDED" | "BANNED"): Promise<ActionResult> {
  if (status === "ACTIVE") return unbanUser(profileId);
  return sanctionUser(profileId, status === "BANNED" ? "ban" : "suspend", "Set from the members table", 0);
}

/** Admin-created test member (kept from the old table). Audit-logged. */
export async function createUserProfile(data: {
  username: string;
  displayName: string;
  institutionId: string;
  role: "STUDENT" | "MODERATOR" | "ADMIN";
  status: "ACTIVE" | "SUSPENDED" | "BANNED";
}): Promise<ActionResult> {
  try {
    const { db, profile: admin } = await requireAdminProfile();
    assertAdminRateLimit(admin.id, "destructive");
    const username = String(data.username ?? "").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 30);
    if (username.length < 3) throw new Error("Username needs 3+ letters or digits");
    const [row] = await db
      .insert(userProfiles)
      .values({
        userId: `mock_${randomUUID()}`,
        username,
        displayName: String(data.displayName ?? username).slice(0, 60),
        institutionId: data.institutionId,
        role: data.role,
        status: data.status,
        onboardingCompleted: true,
      })
      .returning({ id: userProfiles.id });
    await recordAdminAction(db, admin, { action: "USER_ROLE", targetType: "USER", targetId: row?.id, targetLabel: `@${username}`, after: { created: true, role: data.role } });
    revalidatePath("/admin/users");
    return { ok: true, message: "Member created" };
  } catch (error) {
    return fail(error);
  }
}
