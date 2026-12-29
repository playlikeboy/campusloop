/**
 * Weekly growth numbers from the production database. Read only: every query runs
 * inside a READ ONLY transaction, so Postgres refuses any write.
 *
 *   bun run scripts/growth/weekly-report.ts
 *
 * Counts only, no names or emails. The repo is public: never commit the output.
 */
import { neon } from "@neondatabase/serverless";

type Row = Record<string, unknown>;

const databaseUrl = process.env.DATABASE_URL ?? process.env.DB_URL;
if (!databaseUrl) {
  console.error("Missing DATABASE_URL / DB_URL");
  process.exit(1);
}
const sql = neon(databaseUrl);

/** Real students: no seed accounts, staff or AI buddies. */
const REAL = "not p.is_seeded and p.role::text = 'STUDENT' and not coalesce(p.is_ai, false)";
const JOINED_BY_COURSE =
  "exists (select 1 from course_enrollments e where e.profile_id = p.id and e.created_at < p.created_at + interval '1 hour')";
/** Studying does not always refresh last_seen_at, so the later of the two is used. */
const LAST_ACTIVE = `greatest(p.last_seen_at, (select max(lp.updated_at) from course_lecture_progress lp where lp.profile_id = p.id))`;

/** Shown only once everyone in the week has had that many days. */
const back = (days: number) =>
  `case when max(p.created_at) < now() - interval '${days} days' then
     round(100.0 * count(*) filter (where ${LAST_ACTIVE} > p.created_at + interval '${days} days') / count(*))::text || '%'
   else 'too early' end`;

const REPORTS: { title: string; text: string }[] = [
  {
    title: "Members by joining week: did they come back?",
    text: `select to_char(date_trunc('week', p.created_at), 'YYYY-MM-DD') as week, count(*)::int as joined,
        count(*) filter (where ${JOINED_BY_COURSE})::int as for_a_course,
        ${back(1)} as after_1_day, ${back(7)} as after_7_days, ${back(28)} as after_28_days
      from user_profiles p where ${REAL} and p.created_at > date_trunc('week', now()) - interval '10 weeks'
      group by 1 order by 1`,
  },
  {
    title: "Course steps, members who joined for a course in the last 8 weeks",
    text: `with c as (select p.id, date_trunc('week', p.created_at) as w from user_profiles p
          where ${REAL} and ${JOINED_BY_COURSE} and p.created_at > date_trunc('week', now()) - interval '8 weeks'),
        l as (select c.id, count(*) filter (where lp.completed) as done, max(lp.position_sec) as furthest,
            count(distinct (lp.updated_at at time zone 'Asia/Kolkata')::date) as days
          from c join course_lecture_progress lp on lp.profile_id = c.id group by 1)
      select to_char(c.w, 'YYYY-MM-DD') as week, count(*)::int as joined, count(l.id)::int as opened_a_lecture,
        count(*) filter (where l.furthest >= 300)::int as watched_5_min, count(*) filter (where l.done > 0)::int as finished_one,
        count(*) filter (where l.days >= 2)::int as studied_2_days
      from c left join l on l.id = c.id group by c.w order by c.w`,
  },
  {
    title: "Reminders sent in the last 28 days",
    text: `select template_key as template, count(sent_at)::int as sent, count(clicked_at)::int as clicked, count(came_back_at)::int as came_back
      from nudge_sends where sent_at > now() - interval '28 days' group by 1 order by 2 desc limit 20`,
  },
  {
    title: "Members who picked a study day, last 28 days (goal: 40% of those who finished a lecture)",
    text: `with f as (select distinct lp.profile_id as id from course_lecture_progress lp join user_profiles p on p.id = lp.profile_id
          where ${REAL} and lp.completed_at > now() - interval '28 days')
      select count(*)::int as finished_a_lecture,
        count(*) filter (where exists (select 1 from nudge_sends n where n.profile_id = f.id and n.template_key = 'study_plan'
          and n.created_at > now() - interval '28 days'))::int as picked_a_day from f`,
  },
  {
    title: "Lecture questions without an answer",
    text: `select count(*)::int as waiting, coalesce(max(extract(day from now() - q.created_at))::int, 0) as oldest_days
      from course_questions q where not exists (select 1 from course_answers a where a.question_id = q.id)`,
  },
  {
    title: "What members did in the last 28 days (people, not actions)",
    text: `select 'study' as what, count(distinct lp.profile_id)::int as people from course_lecture_progress lp join user_profiles p on p.id = lp.profile_id
        where ${REAL} and lp.updated_at > now() - interval '28 days'
      union all select 'post', count(distinct x.author_id)::int from posts x join user_profiles p on p.id = x.author_id
        where ${REAL} and x.created_at > now() - interval '28 days'
      union all select 'comment', count(distinct x.author_id)::int from comments x join user_profiles p on p.id = x.author_id
        where ${REAL} and x.created_at > now() - interval '28 days'
      union all select 'certificate', count(distinct x.profile_id)::int from course_certificates x join user_profiles p on p.id = x.profile_id
        where ${REAL} and x.issued_at > now() - interval '28 days'
      order by 2 desc`,
  },
];

async function load({ title, text }: (typeof REPORTS)[number]): Promise<string> {
  try {
    const [rows] = (await sql.transaction([sql.query(text)], { readOnly: true })) as Row[][];
    if (rows.length === 0) return `\n${title}\n  nothing yet`;
    const columns = Object.keys(rows[0]);
    const cells = [columns, ...rows.map((row) => columns.map((column) => String(row[column] ?? "-")))];
    const widths = columns.map((_, i) => Math.max(...cells.map((line) => line[i].length)));
    return [`\n${title}`, ...cells.map((line) => `  ${line.map((cell, i) => cell.padEnd(widths[i])).join("  ")}`)].join("\n");
  } catch (error) {
    process.exitCode = 1;
    return `\n${title}\n  failed: ${error instanceof Error ? error.message : String(error)}`;
  }
}

const sections = await Promise.all(REPORTS.map(load));
process.stdout.write(`${sections.join("\n")}\n`);
