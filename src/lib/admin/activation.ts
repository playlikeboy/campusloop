import { type SQL, sql } from "drizzle-orm";

/**
 * New-member activation, for /admin and the weekly Telegram digest. One SQL
 * round trip over members who joined in the window (default 30 days), split
 * by how they arrived and whether they picked a real college.
 *
 * Real members only: is_seeded and is_ai accounts are left out, both as the
 * cohort and as the people who reply.
 *
 * Steps (each counted on its own, so a later step can exceed an earlier one):
 * - signed_up: joined in the window.
 * - got_value: viewed or enrolled in a course, or dwelt on a post
 *   (user_behavior_events COURSE_VIEW, COURSE_ENROLL, POST_DWELL), or has a
 *   course enrollment.
 * - interacted: voted, commented, followed someone or posted.
 * - human_reply: a real member (not the @campusloop account) commented on
 *   their post, replied to their comment, or commented on their welcome post.
 * - d1 / d7: last_seen_at more than 1 / 7 days after signing up. The
 *   *_eligible counts are members old enough to have reached that day.
 *
 * Course arrival: viewed or enrolled in a course within an hour of signing up.
 * Placeholder college: no college or the "viewer-hub" placeholder campus.
 */

export const ACTIVATION_WINDOW_DAYS = 30;
const PLACEHOLDER_SLUG = "viewer-hub";
const OFFICIAL_USERNAME = "campusloop";

export const ACTIVATION_STEPS = [
  { key: "signed_up", label: "Signed up" },
  { key: "got_value", label: "Got value" },
  { key: "interacted", label: "First interaction" },
  { key: "human_reply", label: "Got a human reply" },
  { key: "d1", label: "Back after day 1" },
  { key: "d7", label: "Back after day 7" },
] as const;

export type ActivationStepKey = (typeof ACTIVATION_STEPS)[number]["key"];

export type ActivationCounts = Record<ActivationStepKey, number> & { d1_eligible: number; d7_eligible: number };

export type ActivationSegmentKey = "all" | "course" | "no_course" | "real_college" | "placeholder";

export type ActivationRow = { key: ActivationSegmentKey; label: string; counts: ActivationCounts };

export type ActivationFunnel = { windowDays: number; rows: ActivationRow[] };

export const SEGMENT_LABELS: Record<ActivationSegmentKey, string> = {
  all: "Everyone",
  course: "Came for a course",
  no_course: "Did not come for a course",
  real_college: "Real college",
  placeholder: "Placeholder college",
};

/**
 * The funnel query: one row per (course_arrival, placeholder) pair. `college`
 * narrows to one institution id.
 */
export function activationFunnelSql(options: { windowDays?: number; college?: string | null } = {}): SQL {
  const windowDays = Math.max(1, Math.floor(options.windowDays ?? ACTIVATION_WINDOW_DAYS));
  const window = sql.raw(`interval '${windowDays} days'`);
  const collegeFilter = options.college ? sql`and p.institution_id = ${options.college}` : sql``;
  return sql`
    with c as (
      select p.id, p.created_at, p.last_seen_at,
        (i.id is null or i.slug = ${PLACEHOLDER_SLUG}) as placeholder,
        (exists (select 1 from course_enrollments e where e.profile_id = p.id and e.created_at < p.created_at + interval '1 hour')
          or exists (select 1 from user_behavior_events b where b.user_id = p.id
                     and b.event_type in ('COURSE_VIEW', 'COURSE_ENROLL') and b.created_at < p.created_at + interval '1 hour')
        ) as course_arrival
      from user_profiles p
      left join institutions i on i.id = p.institution_id
      where not p.is_seeded and not p.is_ai and p.created_at >= now() - ${window} ${collegeFilter}
    ),
    humans as (
      select h.id from user_profiles h
      where not h.is_seeded and not h.is_ai and h.username <> ${OFFICIAL_USERNAME}
    )
    select c.course_arrival, c.placeholder,
      count(*)::int as signed_up,
      count(*) filter (where
        exists (select 1 from user_behavior_events b where b.user_id = c.id
                and b.event_type in ('COURSE_VIEW', 'COURSE_ENROLL', 'POST_DWELL'))
        or exists (select 1 from course_enrollments e where e.profile_id = c.id)
      )::int as got_value,
      count(*) filter (where
        exists (select 1 from votes v where v.user_id = c.id)
        or exists (select 1 from comments cm where cm.author_id = c.id)
        or exists (select 1 from follows f where f.follower_id = c.id)
        or exists (select 1 from posts po where po.author_id = c.id)
      )::int as interacted,
      count(*) filter (where
        exists (select 1 from comments r join posts po on po.id = r.post_id
                where po.author_id = c.id and r.author_id <> c.id and r.author_id in (select id from humans))
        or exists (select 1 from comments r join comments mine on mine.id = r.parent_id
                   where mine.author_id = c.id and r.author_id <> c.id and r.author_id in (select id from humans))
        or exists (select 1 from welcome_dms w join comments r on r.post_id = w.message_id
                   where w.user_id = c.id and w.sender = 'welcome_post' and r.author_id <> c.id
                     and r.author_id in (select id from humans))
      )::int as human_reply,
      count(*) filter (where c.last_seen_at > c.created_at + interval '1 day')::int as d1,
      count(*) filter (where c.last_seen_at > c.created_at + interval '7 days')::int as d7,
      count(*) filter (where c.created_at <= now() - interval '1 day')::int as d1_eligible,
      count(*) filter (where c.created_at <= now() - interval '7 days')::int as d7_eligible
    from c
    group by c.course_arrival, c.placeholder
  `;
}

const COUNT_KEYS = [...ACTIVATION_STEPS.map((s) => s.key), "d1_eligible", "d7_eligible"] as const;

function emptyCounts(): ActivationCounts {
  return Object.fromEntries(COUNT_KEYS.map((k) => [k, 0])) as ActivationCounts;
}

const truthy = (v: unknown) => v === true || v === "t" || v === "true" || v === 1;

/** Folds the grouped rows into Everyone plus the four segments. */
export function buildActivationFunnel(rows: Record<string, unknown>[], windowDays = ACTIVATION_WINDOW_DAYS): ActivationFunnel {
  const segments: Record<ActivationSegmentKey, ActivationCounts> = {
    all: emptyCounts(),
    course: emptyCounts(),
    no_course: emptyCounts(),
    real_college: emptyCounts(),
    placeholder: emptyCounts(),
  };
  for (const row of rows) {
    const course = truthy(row.course_arrival);
    const placeholder = truthy(row.placeholder);
    for (const key of [
      "all",
      course ? "course" : "no_course",
      placeholder ? "placeholder" : "real_college",
    ] as ActivationSegmentKey[]) {
      for (const k of COUNT_KEYS) segments[key][k] += Number(row[k] ?? 0) || 0;
    }
  }
  return {
    windowDays,
    rows: (Object.keys(segments) as ActivationSegmentKey[]).map((key) => ({ key, label: SEGMENT_LABELS[key], counts: segments[key] })),
  };
}

/** Share as a whole percent, or null when there is nobody to measure. */
export function activationPct(part: number, whole: number): number | null {
  if (!(whole > 0)) return null;
  return Math.round((part / whole) * 100);
}

/** One plain line for the Telegram digest (no HTML). */
export function activationDigestLine(funnel: ActivationFunnel): string {
  const all = funnel.rows.find((r) => r.key === "all")?.counts ?? emptyCounts();
  const course = funnel.rows.find((r) => r.key === "course")?.counts ?? emptyCounts();
  const p = (n: number, of: number) => {
    const v = activationPct(n, of);
    return v === null ? "–" : `${v}%`;
  };
  return [
    `New members, ${funnel.windowDays}d: ${all.signed_up} signed up`,
    `value ${p(all.got_value, all.signed_up)}`,
    `interacted ${p(all.interacted, all.signed_up)}`,
    `human reply ${p(all.human_reply, all.signed_up)}`,
    `D1 ${p(all.d1, all.d1_eligible)}`,
    `D7 ${p(all.d7, all.d7_eligible)}`,
    `course arrivals ${course.signed_up} (D1 ${p(course.d1, course.d1_eligible)})`,
  ].join(" · ");
}
