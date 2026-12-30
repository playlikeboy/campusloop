import "server-only";

import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { ensureDirectConversation, sendBuddyMessage } from "@/server/ai-buddy/deliver";
import { isBlockedEitherWay } from "@/server/social/blocks";
import { buildWelcome, seededRandom, type WelcomeFacts, type WelcomeSender } from "@/lib/welcome-dms/messages";

/**
 * Sends each new member a welcome DM from @campusloop a few minutes after they
 * join, and one from the founder (@sh20raj) 25 to 90 minutes after that, so the
 * second one reads like a personal note rather than part of a batch.
 *
 * Runs from the AI-buddy cron (every 10 minutes) but does not depend on the AI
 * pause switch: no model is involved. Set WELCOME_DMS_ENABLED=false to stop it.
 * The welcome_dms row (drizzle/manual/0027_welcome_dms.sql) is claimed before
 * sending, so a message goes out at most once per member and sender.
 */

export const WELCOME_SENDERS: Record<WelcomeSender, string> = {
  campusloop: "campusloop",
  founder: "sh20raj",
};

/** Members who joined within this window get the welcome DMs. */
export const WELCOME_WINDOW_HOURS = 72;
/** At most this many members are handled per cron run. */
export const WELCOME_BATCH = 10;

/** Minutes after joining before each sender's message goes out. */
export function welcomeDelayMinutes(sender: WelcomeSender, memberId: string): number {
  if (sender === "campusloop") return 2;
  return 25 + Math.floor(seededRandom(`${memberId}:delay`)() * 66);
}

type Candidate = {
  id: string;
  display_name: string;
  branch: string | null;
  year: number | null;
  interests: unknown;
  created_at: string | Date;
  institution_id: string | null;
  college_name: string | null;
  college_slug: string | null;
  college_members: number;
  sent: string[] | null;
};

async function senderIds(): Promise<Partial<Record<WelcomeSender, string>>> {
  const rows = (await getDb().execute(
    sql`select id, username from user_profiles where username in (${WELCOME_SENDERS.campusloop}, ${WELCOME_SENDERS.founder}) and status = 'ACTIVE'`
  )) as unknown as { rows?: { id: string; username: string }[] } | { id: string; username: string }[];
  const list = Array.isArray(rows) ? rows : (rows.rows ?? []);
  const out: Partial<Record<WelcomeSender, string>> = {};
  for (const r of list) {
    if (r.username === WELCOME_SENDERS.campusloop) out.campusloop = r.id;
    if (r.username === WELCOME_SENDERS.founder) out.founder = r.id;
  }
  return out;
}

async function candidates(limit: number): Promise<Candidate[]> {
  const res = (await getDb().execute(sql`
    select p.id, p.display_name, p.branch, p.year, p.interests, p.created_at, p.institution_id,
      i.name as college_name, i.slug as college_slug,
      (select count(*)::int from user_profiles m
         where m.institution_id = p.institution_id and m.is_seeded = false and m.is_ai = false and m.status = 'ACTIVE') as college_members,
      (select array_agg(w.sender) from welcome_dms w where w.user_id = p.id) as sent
    from user_profiles p
    left join institutions i on i.id = p.institution_id
    where p.onboarding_completed = true and p.status = 'ACTIVE' and p.is_seeded = false and p.is_ai = false
      and p.username not in (${WELCOME_SENDERS.campusloop}, ${WELCOME_SENDERS.founder})
      and p.created_at > now() - make_interval(hours => ${WELCOME_WINDOW_HOURS})
      and (select count(*) from welcome_dms w where w.user_id = p.id and w.sender in ('campusloop', 'founder')) < 2
    order by p.created_at
    limit ${limit}
  `)) as unknown as { rows?: Candidate[] } | Candidate[];
  return Array.isArray(res) ? res : (res.rows ?? []);
}

/** Claims the (member, sender) row. Returns false when another run already did. */
async function claim(memberId: string, sender: WelcomeSender, body: string): Promise<boolean> {
  const res = (await getDb().execute(
    sql`insert into welcome_dms (user_id, sender, body) values (${memberId}, ${sender}, ${body}) on conflict do nothing returning user_id`
  )) as unknown as { rows?: unknown[] } | unknown[];
  const rows = Array.isArray(res) ? res : (res.rows ?? []);
  return rows.length > 0;
}

export function factsFor(c: Candidate): WelcomeFacts {
  return {
    memberId: c.id,
    displayName: c.display_name,
    collegeName: c.college_name,
    collegeSlug: c.college_slug,
    branch: c.branch,
    year: c.year,
    interests: Array.isArray(c.interests) ? (c.interests as unknown[]).map(String) : [],
    collegeMembers: Number(c.college_members) || 0,
  };
}

export async function sweepWelcomeDms({ now = new Date(), dryRun = false } = {}) {
  if (process.env.WELCOME_DMS_ENABLED === "false") return { paused: true, sent: 0, planned: [] as string[] };
  const senders = await senderIds();
  const rows = await candidates(WELCOME_BATCH);
  const planned: string[] = [];
  let sent = 0;

  for (const row of rows) {
    const joined = new Date(row.created_at).getTime();
    const already = new Set(row.sent ?? []);
    // Official message first; the founder's only after it.
    for (const sender of ["campusloop", "founder"] as const) {
      if (already.has(sender)) continue;
      if (sender === "founder" && !already.has("campusloop")) break;
      const senderId = senders[sender];
      if (!senderId) continue;
      if (now.getTime() - joined < welcomeDelayMinutes(sender, row.id) * 60_000) break;

      const body = buildWelcome(sender, factsFor(row));
      planned.push(`${sender} -> ${row.id}`);
      if (dryRun) break;
      if (await isBlockedEitherWay(senderId, row.id)) {
        await claim(row.id, sender, "");
        already.add(sender);
        continue;
      }
      if (!(await claim(row.id, sender, body))) break;
      try {
        const conversationId = await ensureDirectConversation(senderId, row.id);
        const messageId = await sendBuddyMessage(conversationId, senderId, body);
        await getDb().execute(
          sql`update welcome_dms set conversation_id = ${conversationId}, message_id = ${messageId} where user_id = ${row.id} and sender = ${sender}`
        );
        sent += 1;
        already.add(sender);
      } catch (error) {
        // Release the claim so the next run retries.
        await getDb().execute(sql`delete from welcome_dms where user_id = ${row.id} and sender = ${sender}`);
        console.error("[welcome-dms] send failed:", error);
        break;
      }
    }
  }
  return { paused: false, sent, planned };
}
