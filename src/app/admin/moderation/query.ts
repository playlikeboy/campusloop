import "server-only";

import { type SQL, sql } from "drizzle-orm";
import type { Db } from "@/app/admin/_lib/db-context";

/**
 * Moderation queue: posts, comments and confessions in one list, with their
 * open-report counts. Seeded content is left out. Every view is limited to
 * 100 rows; the keyword filter is a bound ILIKE on the body (trigram-indexed
 * for posts).
 */

export const MOD_VIEWS = ["reported", "held", "recent", "removed"] as const;
export type ModView = (typeof MOD_VIEWS)[number];
export const MOD_TYPES = ["all", "post", "comment", "confession"] as const;
export type ModType = (typeof MOD_TYPES)[number];

export type ModFilters = { view: ModView; type: ModType; q: string };

export function parseModFilters(sp: Record<string, string | string[] | undefined>): ModFilters {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const view = MOD_VIEWS.find((v) => v === one(sp.view)) ?? "reported";
  const type = MOD_TYPES.find((v) => v === one(sp.type)) ?? "all";
  const q = one(sp.q).replace(/[%_\\]/g, " ").trim().slice(0, 80);
  return { view, type, q };
}

export type ModItem = {
  key: string;
  kind: "post" | "comment";
  id: string;
  isConfession: boolean;
  body: string;
  status: string;
  createdAt: string;
  authorId: string | null;
  author: string | null;
  anonymous: boolean;
  college: string | null;
  openReports: number;
  totalReports: number;
  lastReason: string | null;
  riskScore: number;
  postId: string;
};

function rowsOf(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  return ((result as { rows?: unknown[] })?.rows ?? []) as Record<string, unknown>[];
}

export async function listModItems(db: Db, f: ModFilters): Promise<ModItem[]> {
  const like = f.q ? `%${f.q}%` : null;
  const statusFor = (alias: string): SQL => {
    const a = sql.raw(alias);
    if (f.view === "held") return sql`${a}.status = 'PENDING_REVIEW'`;
    if (f.view === "removed") return sql`${a}.status in ('HIDDEN', 'DELETED')`;
    if (f.view === "recent") return sql`${a}.status = 'PUBLISHED'`;
    return sql`true`;
  };
  const reportedOnly = f.view === "reported" ? sql`and coalesce(r.open_n, 0) > 0` : sql``;
  const wantPosts = f.type === "all" || f.type === "post" || f.type === "confession";
  const wantComments = f.type === "all" || f.type === "comment";
  const postType = f.type === "confession" ? sql`and po.type = 'CONFESSION'` : f.type === "post" ? sql`and po.type <> 'CONFESSION'` : sql``;
  const since = f.view === "recent" ? sql`and x.created_at >= now() - interval '30 days'` : sql``;

  const parts: SQL[] = [];
  if (wantPosts) {
    parts.push(sql`
      select 'post' as kind, po.id, po.id as post_id, po.type = 'CONFESSION' as is_confession,
        coalesce(nullif(po.title, '') || ': ', '') || po.body as body, po.status::text as status, po.created_at,
        po.author_id, a.username as author, po.is_anonymous as anonymous, i.name as college, po.risk_score,
        coalesce(r.open_n, 0) as open_n, coalesce(r.total_n, 0) as total_n, r.last_reason
      from posts po
      left join user_profiles a on a.id = po.author_id
      left join institutions i on i.id = po.institution_id
      left join lateral (
        select count(*) filter (where status = 'OPEN')::int as open_n, count(*)::int as total_n,
               (array_agg(reason order by created_at desc))[1] as last_reason
        from reports where target_type = 'POST' and target_id = po.id
      ) r on true
      where not po.is_seeded and ${statusFor("po")} ${postType} ${reportedOnly}
        ${like ? sql`and (po.body ilike ${like} or po.title ilike ${like})` : sql``}
    `);
  }
  if (wantComments) {
    parts.push(sql`
      select 'comment', c.id, c.post_id, false, c.body, c.status::text, c.created_at,
        c.author_id, a.username, c.is_anonymous, i.name, 0,
        coalesce(r.open_n, 0), coalesce(r.total_n, 0), r.last_reason
      from comments c
      left join user_profiles a on a.id = c.author_id
      left join institutions i on i.id = a.institution_id
      left join lateral (
        select count(*) filter (where status = 'OPEN')::int as open_n, count(*)::int as total_n,
               (array_agg(reason order by created_at desc))[1] as last_reason
        from reports where target_type = 'COMMENT' and target_id = c.id
      ) r on true
      where (a.id is null or not a.is_seeded) and ${statusFor("c")} ${reportedOnly}
        ${like ? sql`and c.body ilike ${like}` : sql``}
    `);
  }
  if (!parts.length) return [];
  const order = f.view === "reported" ? sql`x.open_n desc, x.created_at desc` : f.view === "held" ? sql`x.risk_score desc, x.created_at desc` : sql`x.created_at desc`;
  const rows = rowsOf(
    await db.execute(sql`
      select * from (${sql.join(parts, sql` union all `)}) x
      where true ${since}
      order by ${order}
      limit 100
    `)
  );
  return rows.map((r) => ({
    key: `${r.kind}:${r.id}`,
    kind: String(r.kind) as "post" | "comment",
    id: String(r.id),
    postId: String(r.post_id),
    isConfession: Boolean(r.is_confession),
    body: String(r.body ?? "").slice(0, 600),
    status: String(r.status),
    createdAt: new Date(String(r.created_at)).toISOString(),
    // Anonymous content never shows its author in the queue (reveals are audited elsewhere).
    authorId: r.author_id && !r.anonymous ? String(r.author_id) : null,
    author: r.author && !r.anonymous ? String(r.author) : null,
    anonymous: Boolean(r.anonymous),
    college: r.college ? String(r.college) : null,
    openReports: Number(r.open_n ?? 0),
    totalReports: Number(r.total_n ?? 0),
    lastReason: r.last_reason ? String(r.last_reason) : null,
    riskScore: Number(r.risk_score ?? 0),
  }));
}

export type ModCounts = { reported: number; held: number; removed: number; chatReports: number; askReports: number };

export async function modCounts(db: Db): Promise<ModCounts> {
  const r = rowsOf(
    await db.execute(sql`
      select
        (select count(distinct (target_type, target_id))::int from reports where status = 'OPEN' and target_type in ('POST', 'COMMENT')) as reported,
        (select count(*)::int from posts where status = 'PENDING_REVIEW') as held,
        (select count(*)::int from posts where status in ('HIDDEN', 'DELETED') and not is_seeded)
          + (select count(*)::int from comments where status in ('HIDDEN', 'DELETED')) as removed,
        (select count(*)::int from random_reports where status is distinct from 'RESOLVED') as chat,
        (select count(*)::int from reports where status = 'OPEN' and target_type = 'ASK_MESSAGE') as ask
    `)
  )[0];
  return {
    reported: Number(r?.reported ?? 0),
    held: Number(r?.held ?? 0),
    removed: Number(r?.removed ?? 0),
    chatReports: Number(r?.chat ?? 0),
    askReports: Number(r?.ask ?? 0),
  };
}

export type MostReported = { authors: { id: string; username: string; reports: number; items: number }[] };

/** Members whose posts, comments or profile drew the most reports in 90 days. */
export async function mostReported(db: Db): Promise<MostReported> {
  const rows = rowsOf(
    await db.execute(sql`
      with r as (
        select coalesce(po.author_id, c.author_id, case when rp.target_type = 'USER' then rp.target_id end) as uid,
               rp.target_type, rp.target_id
        from reports rp
        left join posts po on rp.target_type = 'POST' and po.id = rp.target_id
        left join comments c on rp.target_type = 'COMMENT' and c.id = rp.target_id
        where rp.created_at >= now() - interval '90 days'
          -- Anonymous posts and comments never point back to their author here:
          -- revealing an anonymous author goes through the audited reveal flow.
          and not coalesce(po.is_anonymous, false) and not coalesce(c.is_anonymous, false)
      )
      select p.id, p.username, count(*)::int as reports, count(distinct (r.target_type, r.target_id))::int as items
      from r join user_profiles p on p.id = r.uid
      group by p.id, p.username order by reports desc limit 8
    `)
  );
  return { authors: rows.map((r) => ({ id: String(r.id), username: String(r.username), reports: Number(r.reports), items: Number(r.items) })) };
}
