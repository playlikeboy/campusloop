"use server";

import { sql } from "drizzle-orm";
import { requireAdminProfile } from "@/server/admin/guard";

export type PaletteMember = { id: string; username: string; displayName: string; college: string };

/**
 * Member lookup for the admin Cmd+K palette. ADMIN only; the query is a bound
 * prefix/substring match on username and name, 6 results, seeded and AI
 * accounts included (admins sometimes need them) but flagged by the caller's UI.
 */
export async function searchMembersForPalette(query: string): Promise<PaletteMember[]> {
  const { db } = await requireAdminProfile();
  const q = String(query ?? "")
    .replace(/^@/, "")
    .replace(/[%_\\]/g, "")
    .trim()
    .slice(0, 40);
  if (q.length < 2) return [];
  const result = await db.execute(sql`
    select p.id, p.username, p.display_name, i.name as college
    from user_profiles p join institutions i on i.id = p.institution_id
    where p.username ilike ${`${q}%`} or p.display_name ilike ${`%${q}%`}
    order by (p.username ilike ${`${q}%`}) desc, p.is_seeded asc, p.last_seen_at desc nulls last
    limit 6
  `);
  const rows = (Array.isArray(result) ? result : ((result as { rows?: unknown[] }).rows ?? [])) as Record<string, unknown>[];
  return rows.map((r) => ({ id: String(r.id), username: String(r.username), displayName: String(r.display_name), college: String(r.college ?? "") }));
}
