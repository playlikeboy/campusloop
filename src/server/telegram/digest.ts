/** Loads the last-24h numbers for the admin daily digest. Real (non-seeded) accounts only. */

import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { activationDigestLine, activationFunnelSql, buildActivationFunnel } from "@/server/admin/activation";
import type { DigestStats } from "./admin-log-format";

type Row = Record<string, unknown>;

async function one(query: ReturnType<typeof sql>): Promise<Row> {
  const res = await getDb().execute(query);
  return ((res as unknown as { rows?: Row[] }).rows ?? [])[0] ?? {};
}

const n = (v: unknown) => Number(v ?? 0) || 0;

/** Sunday in IST: the digest that day also carries the 30-day new-member activation line. */
export function isWeeklyDigestDay(now: Date): boolean {
  return new Date(now.getTime() + 330 * 60_000).getUTCDay() === 0;
}

async function loadActivationLine(): Promise<string | null> {
  try {
    const res = await getDb().execute(activationFunnelSql());
    return activationDigestLine(buildActivationFunnel(((res as unknown as { rows?: Row[] }).rows ?? []) as Row[]));
  } catch (error) {
    console.error("[digest] activation failed:", error);
    return null;
  }
}

export async function loadDigestStats({ now = new Date() }: { now?: Date } = {}): Promise<DigestStats> {
  const activationPromise = isWeeklyDigestDay(now) ? loadActivationLine() : Promise.resolve(null);
  const [people, content, comments, asks, topCollege, topPost] = await Promise.all([
    one(sql`
      select
        count(*) filter (where created_at >= now() - interval '1 day')::int as signups,
        count(*) filter (where onboarding_completed and updated_at >= now() - interval '1 day' and created_at >= now() - interval '1 day')::int as onboarded,
        count(*) filter (where is_college_verified and verified_at >= now() - interval '1 day')::int as verified,
        count(*) filter (where last_seen_at >= now() - interval '1 day')::int as dau,
        count(*) filter (where last_seen_at >= now() - interval '7 days')::int as wau,
        count(*)::int as total
      from user_profiles where is_seeded = false`),
    one(sql`
      select
        count(*) filter (where type <> 'CONFESSION')::int as posts,
        count(*) filter (where type = 'CONFESSION')::int as confessions
      from posts where is_seeded = false and created_at >= now() - interval '1 day'`),
    one(sql`select count(*)::int as c from comments where created_at >= now() - interval '1 day'`),
    one(sql`select count(*)::int as c from ask_messages where created_at >= now() - interval '1 day'`).catch((): Row => ({})),
    one(sql`
      select i.name as name, count(*)::int as signups
      from user_profiles u join institutions i on i.id = u.institution_id
      where u.is_seeded = false and u.created_at >= now() - interval '1 day'
      group by i.name order by signups desc limit 1`),
    one(sql`
      select p.id as id, coalesce(p.title, p.body) as preview,
             (coalesce(s.votes, 0) + 2 * coalesce(s.comments, 0) + 3 * coalesce(s.shares, 0))::int as score
      from posts p left join post_engagement_stats s on s.post_id = p.id
      where p.is_seeded = false and p.status = 'PUBLISHED' and p.type <> 'CONFESSION' and p.is_anonymous = false
        and p.created_at >= now() - interval '1 day'
      order by score desc, p.created_at desc limit 1`).catch((): Row => ({})),
  ]);

  return {
    signups: n(people.signups),
    onboarded: n(people.onboarded),
    verified: n(people.verified),
    dau: n(people.dau),
    wau: n(people.wau),
    totalMembers: n(people.total),
    posts: n(content.posts),
    confessions: n(content.confessions),
    comments: n(comments.c),
    asks: n(asks.c),
    topCollege: topCollege.name ? { name: String(topCollege.name), signups: n(topCollege.signups) } : null,
    topPost: topPost.id ? { id: String(topPost.id), preview: String(topPost.preview ?? ""), score: n(topPost.score) } : null,
    activation: await activationPromise,
  };
}
