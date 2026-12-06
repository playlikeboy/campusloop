import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { activationDigestLine, activationFunnelSql, activationPct, buildActivationFunnel } from "./activation";

const render = (options?: Parameters<typeof activationFunnelSql>[0]) => new PgDialect().sqlToQuery(activationFunnelSql(options));
const squash = (s: string) => s.replace(/\s+/g, " ");

describe("activationFunnelSql", () => {
  it("only counts real members in the window", () => {
    const q = render();
    const text = squash(q.sql);
    expect(text).toContain("not p.is_seeded and not p.is_ai");
    expect(text).toContain("interval '30 days'");
    expect(text).toContain("not h.is_seeded and not h.is_ai");
  });

  it("measures every step from the right tables", () => {
    const text = squash(render().sql);
    expect(text).toMatch(/user_behavior_events b where b.user_id = c.id and b.event_type in \('COURSE_VIEW', 'COURSE_ENROLL', 'POST_DWELL'\)/);
    for (const t of ["from votes v", "from comments cm", "from follows f", "from posts po", "welcome_dms w"]) expect(text).toContain(t);
    expect(text).toContain("c.last_seen_at > c.created_at + interval '1 day'");
    expect(text).toContain("c.last_seen_at > c.created_at + interval '7 days'");
    expect(text).toContain("group by c.course_arrival, c.placeholder");
  });

  it("binds the college and placeholder as parameters", () => {
    const q = render({ college: "inst_1", windowDays: 14 });
    expect(q.params).toContain("inst_1");
    expect(q.params).toContain("viewer-hub");
    expect(q.params).toContain("campusloop");
    expect(squash(q.sql)).toContain("interval '14 days'");
    expect(render().params).not.toContain("inst_1");
  });

  it("never puts a raw window into SQL", () => {
    expect(squash(render({ windowDays: 2.7 }).sql)).toContain("interval '2 days'");
    expect(squash(render({ windowDays: -5 }).sql)).toContain("interval '1 days'");
  });
});

describe("buildActivationFunnel", () => {
  const rows = [
    { course_arrival: true, placeholder: true, signed_up: 10, got_value: 10, interacted: 1, human_reply: 0, d1: 2, d7: 1, d1_eligible: 9, d7_eligible: 5 },
    { course_arrival: false, placeholder: false, signed_up: 5, got_value: 2, interacted: 2, human_reply: 1, d1: 1, d7: 0, d1_eligible: 5, d7_eligible: 4 },
    { course_arrival: "t", placeholder: "f", signed_up: 3, got_value: 3, interacted: 0, human_reply: 0, d1: 0, d7: 0, d1_eligible: 3, d7_eligible: 0 },
  ];

  it("adds up everyone and each split", () => {
    const f = buildActivationFunnel(rows);
    const by = Object.fromEntries(f.rows.map((r) => [r.key, r.counts]));
    expect(by.all.signed_up).toBe(18);
    expect(by.course.signed_up).toBe(13);
    expect(by.no_course.signed_up).toBe(5);
    expect(by.placeholder.signed_up).toBe(10);
    expect(by.real_college.signed_up).toBe(8);
    expect(by.all.d1_eligible).toBe(17);
    expect(by.course.signed_up + by.no_course.signed_up).toBe(by.all.signed_up);
  });

  it("writes a digest line with real numbers and no fake zeros", () => {
    const line = activationDigestLine(buildActivationFunnel(rows));
    expect(line).toContain("18 signed up");
    expect(line).toContain("D1 18%");
    expect(activationDigestLine(buildActivationFunnel([]))).toContain("D1 –");
  });

  it("returns null shares for empty groups", () => {
    expect(activationPct(1, 0)).toBeNull();
    expect(activationPct(1, 3)).toBe(33);
  });
});
