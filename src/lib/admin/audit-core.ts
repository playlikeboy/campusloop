/**
 * Pure half of the admin audit logger: builds the row, diffs before/after and
 * redacts secrets. No database import, so it is unit-tested directly.
 */

export const ADMIN_ACTIONS = [
  "USER_VERIFY",
  "USER_UNVERIFY",
  "USER_CHANGE_COLLEGE",
  "USER_POINTS",
  "USER_BAN",
  "USER_SUSPEND",
  "USER_UNBAN",
  "USER_SHADOW_LIMIT",
  "USER_SHADOW_UNLIMIT",
  "USER_FORCE_LOGOUT",
  "USER_RESET_AVATAR",
  "USER_RESET_NAME",
  "USER_NOTIFY",
  "USER_EMAIL",
  "USER_ROLE",
  "USER_DELETE",
  "USERS_EXPORT_CSV",
  "CONTENT_HIDE",
  "CONTENT_DELETE",
  "CONTENT_RESTORE",
  "CONTENT_WARN_AUTHOR",
  "SETTING_CHANGE",
] as const;
export type AdminAction = (typeof ADMIN_ACTIONS)[number];

export type AuditTargetType = "USER" | "POST" | "COMMENT" | "SETTING" | "EXPORT";

export type AuditActor = { id: string; username?: string | null };

export type AuditInput = {
  action: AdminAction;
  targetType: AuditTargetType;
  targetId?: string | null;
  /** Human label for the list, e.g. "@riya" or the first words of a post. */
  targetLabel?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  reason?: string | null;
};

export type AuditRow = {
  adminId: string;
  adminUsername: string | null;
  action: AdminAction;
  targetType: AuditTargetType;
  targetId: string | null;
  targetLabel: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  reason: string | null;
};

/** Keys whose values never reach the audit log. */
const SECRET_KEY = /pass(word)?|secret|token|p256dh|^auth$|endpoint|cookie|session|api[_-]?key/i;
const MAX_STRING = 500;

function clean(value: unknown, depth = 0): unknown {
  if (value === undefined) return null;
  if (value === null || typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
  if (depth > 3) return "[nested]";
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => clean(v, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEY.test(k) ? "[redacted]" : clean(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

export function redact(obj: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  if (!obj) return null;
  return clean(obj) as Record<string, unknown>;
}

/**
 * Keep only the keys that changed between before and after, so the log shows
 * "status: ACTIVE -> BANNED" rather than two full rows. Keys only on one side
 * are kept. Both null -> both null.
 */
export function diffState(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined
): { before: Record<string, unknown> | null; after: Record<string, unknown> | null } {
  const b = redact(before);
  const a = redact(after);
  if (!b || !a) return { before: b, after: a };
  const keys = new Set([...Object.keys(b), ...Object.keys(a)]);
  const outB: Record<string, unknown> = {};
  const outA: Record<string, unknown> = {};
  for (const k of keys) {
    if (JSON.stringify(b[k]) === JSON.stringify(a[k])) continue;
    if (k in b) outB[k] = b[k];
    if (k in a) outA[k] = a[k];
  }
  return { before: outB, after: outA };
}

export function buildAuditRow(actor: AuditActor, input: AuditInput): AuditRow {
  if (!actor?.id) throw new Error("Audit entry needs an admin id");
  const { before, after } = diffState(input.before, input.after);
  const reason = input.reason?.trim();
  return {
    adminId: actor.id,
    adminUsername: actor.username ?? null,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId ?? null,
    targetLabel: input.targetLabel ? input.targetLabel.slice(0, 140) : null,
    before,
    after,
    reason: reason ? reason.slice(0, 1000) : null,
  };
}

/** One-line summary of a before/after pair: "status: ACTIVE → BANNED · points: 10 → 60". */
export function summariseChange(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null
): string {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  const show = (v: unknown) => (v === null || v === undefined ? "none" : typeof v === "object" ? JSON.stringify(v) : String(v));
  return [...keys]
    .map((k) => `${k}: ${show(before?.[k])} → ${show(after?.[k])}`)
    .join(" · ");
}
