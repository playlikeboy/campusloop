import "server-only";

import { type SQL, sql } from "drizzle-orm";
import type { UserFilters } from "@/server/admin/user-filters";
import type { Db } from "@/app/admin/_lib/db-context";

/**
 * SQL for the /admin/users table and its CSV export, built only from a parsed
 * UserFilters object (src/server/admin/user-filters.ts). Seeded and AI accounts
 * are never listed. Every value is a bound parameter; sort columns come from a
 * fixed map.
 */

function rowsOf(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  return ((result as { rows?: unknown[] })?.rows ?? []) as Record<string, unknown>[];
}

export function whereFor(f: UserFilters): SQL {
  const parts: SQL[] = [sql`not p.is_seeded`, sql`not p.is_ai`];
  if (f.q) {
    const like = `%${f.q}%`;
    parts.push(sql`(p.username ilike ${like} or p.display_name ilike ${like} or p.email ilike ${like} or i.name ilike ${like})`);
  }
  if (f.college) parts.push(sql`p.institution_id = ${f.college}`);
  if (f.country === "INTL") parts.push(sql`i.country_code <> 'IN'`);
  else if (f.country) parts.push(sql`i.country_code = ${f.country}`);
  if (f.verified === "yes") parts.push(sql`p.is_college_verified`);
  if (f.verified === "no") parts.push(sql`not p.is_college_verified`);
  if (f.onboarding === "done") parts.push(sql`p.onboarding_completed`);
  if (f.onboarding === "pending") parts.push(sql`not p.onboarding_completed`);
  if (f.status === "active") parts.push(sql`p.status = 'ACTIVE'`);
  if (f.status === "suspended") parts.push(sql`p.status = 'SUSPENDED'`);
  if (f.status === "banned") parts.push(sql`p.status = 'BANNED'`);
  if (f.status === "shadow") parts.push(sql`coalesce(s.shadow_limited, false)`);
  if (f.source === "invited") parts.push(sql`p.referred_by_id is not null`);
  if (f.source === "direct") parts.push(sql`p.referred_by_id is null`);
  if (f.activeWithin) parts.push(sql`p.last_seen_at >= now() - ${sql.raw(`interval '${f.activeWithin} days'`)}`);
  if (f.dormant) parts.push(sql`(p.last_seen_at is null or p.last_seen_at < now() - ${sql.raw(`interval '${f.dormant} days'`)})`);
  return sql.join(parts, sql` and `);
}

const SORT_SQL: Record<UserFilters["sort"], string> = {
  recent: "p.created_at",
  oldest: "p.created_at",
  active: "p.last_seen_at",
  points: "p.points",
  name: "lower(p.display_name)",
};

function orderFor(f: UserFilters): SQL {
  const dir = f.sort === "oldest" ? "asc" : f.dir;
  return sql.raw(`${SORT_SQL[f.sort]} ${dir} nulls last, p.id`);
}

export type AdminUserRow = {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  email: string | null;
  avatarUrl: string | null;
  college: string;
  collegeId: string;
  /** ISO alpha-2 of the college's country. */
  countryCode: string;
  verified: boolean;
  verificationMethod: string | null;
  onboarded: boolean;
  status: "ACTIVE" | "SUSPENDED" | "BANNED";
  role: string;
  shadowLimited: boolean;
  suspendedUntil: string | null;
  points: number;
  posts: number;
  invitedBy: string | null;
  lastSeenAt: string | null;
  createdAt: string;
  /** Plus / Pro pass in force right now ("FREE" otherwise). Pro gets priority support. */
  plan: "FREE" | "PLUS" | "PRO";
};

const SELECT = sql`
  p.id, p.user_id, p.username, p.display_name, p.email, p.avatar_url, i.name as college, i.id as college_id, i.country_code,
  p.is_college_verified, p.verification_method, p.onboarding_completed, p.status, p.role, p.points,
  coalesce(s.shadow_limited, false) as shadow_limited, s.suspended_until,
  ref.username as invited_by, p.last_seen_at, p.created_at,
  case when p.plan_expires_at > now() then p.plan else 'FREE' end as active_plan,
  (select count(*)::int from posts po where po.author_id = p.id and not po.is_anonymous) as posts
`;
const FROM = sql`
  from user_profiles p
  join institutions i on i.id = p.institution_id
  left join user_sanctions s on s.profile_id = p.id
  left join user_profiles ref on ref.id = p.referred_by_id
`;

function mapRow(r: Record<string, unknown>): AdminUserRow {
  const iso = (v: unknown) => (v ? new Date(String(v)).toISOString() : null);
  return {
    id: String(r.id),
    userId: String(r.user_id),
    username: String(r.username),
    displayName: String(r.display_name),
    email: r.email ? String(r.email) : null,
    avatarUrl: r.avatar_url ? String(r.avatar_url) : null,
    college: String(r.college ?? ""),
    collegeId: String(r.college_id ?? ""),
    countryCode: String(r.country_code ?? "IN"),
    verified: Boolean(r.is_college_verified),
    verificationMethod: r.verification_method ? String(r.verification_method) : null,
    onboarded: Boolean(r.onboarding_completed),
    status: String(r.status) as AdminUserRow["status"],
    role: String(r.role),
    shadowLimited: Boolean(r.shadow_limited),
    suspendedUntil: iso(r.suspended_until),
    points: Number(r.points ?? 0),
    posts: Number(r.posts ?? 0),
    invitedBy: r.invited_by ? String(r.invited_by) : null,
    lastSeenAt: iso(r.last_seen_at),
    createdAt: iso(r.created_at) ?? new Date(0).toISOString(),
    plan: r.active_plan === "PRO" || r.active_plan === "PLUS" ? r.active_plan : "FREE",
  };
}

export async function listUsers(db: Db, f: UserFilters): Promise<{ rows: AdminUserRow[]; total: number }> {
  const where = whereFor(f);
  const [rows, total] = await Promise.all([
    db.execute(sql`select ${SELECT} ${FROM} where ${where} order by ${orderFor(f)} limit ${f.pageSize} offset ${(f.page - 1) * f.pageSize}`),
    db.execute(sql`select count(*)::int as n ${FROM} where ${where}`),
  ]);
  return { rows: rowsOf(rows).map(mapRow), total: Number(rowsOf(total)[0]?.n ?? 0) };
}

/** Up to `cap` rows for CSV export, same filters and order. */
export async function exportUsers(db: Db, f: UserFilters, cap = 5000): Promise<AdminUserRow[]> {
  return rowsOf(
    await db.execute(sql`select ${SELECT} ${FROM} where ${whereFor(f)} order by ${orderFor(f)} limit ${cap}`)
  ).map(mapRow);
}

export type UserSummary = { total: number; banned: number; suspended: number; shadow: number; verified: number; online: number };

export async function userSummary(db: Db): Promise<UserSummary> {
  const r = rowsOf(
    await db.execute(sql`
      select count(*)::int as total,
        count(*) filter (where p.status = 'BANNED')::int as banned,
        count(*) filter (where p.status = 'SUSPENDED')::int as suspended,
        count(*) filter (where s.shadow_limited)::int as shadow,
        count(*) filter (where p.is_college_verified)::int as verified,
        count(*) filter (where p.last_seen_at >= now() - interval '15 minutes')::int as online
      from user_profiles p left join user_sanctions s on s.profile_id = p.id
      where not p.is_seeded and not p.is_ai
    `)
  )[0];
  return {
    total: Number(r?.total ?? 0),
    banned: Number(r?.banned ?? 0),
    suspended: Number(r?.suspended ?? 0),
    shadow: Number(r?.shadow ?? 0),
    verified: Number(r?.verified ?? 0),
    online: Number(r?.online ?? 0),
  };
}
