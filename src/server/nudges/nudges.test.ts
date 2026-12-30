import { describe, expect, it } from "vitest";
import {
  type ArmStats,
  armKey,
  BANDIT,
  capBlocker,
  chooseVariant,
  DEFAULT_SETTINGS,
  isDuplicate,
  isQuietMinute,
  isStopped,
  mulberry32,
  normalizeSettings,
  type NudgeSettings,
  planNudge,
  posteriorMean,
  preferredHours,
  renderNudge,
  sampleBeta,
  sendTimeOk,
  shouldPauseTrigger,
  templateBlocker,
  type UserNudgeStats,
  variantEligible,
  windowOpen,
} from "@/lib/nudges/engine";
import { fillVariables, NUDGE_TEMPLATES, SAMPLE_VARS, TEMPLATE_BY_KEY, variablesIn } from "@/lib/nudges/templates";

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** A UTC instant for an IST wall-clock time (IST = UTC+5:30). */
function ist(date: string, hh: number, mm = 0): Date {
  return new Date(Date.parse(`${date}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00+05:30`));
}

// 2026-12-09 is a Wednesday, 2026-12-12 a Saturday.
const WED_6PM = ist("2026-12-09", 18);

function student(overrides: Partial<UserNudgeStats> = {}, vars: UserNudgeStats["vars"] = {}): UserNudgeStats {
  return {
    profileId: "p1",
    vars: { first_name: "Riya", college: "BIT Mesra", ...vars },
    lastSeenAt: new Date(WED_6PM.getTime() - 4 * DAY),
    createdAt: new Date(WED_6PM.getTime() - 90 * DAY),
    onboardingCompleted: true,
    verified: true,
    collegeNotPicked: false,
    birthdayToday: false,
    streakAtRisk: false,
    hasPosted: true,
    pushable: true,
    emailable: true,
    remindersEnabled: true,
    history: [],
    ...overrides,
  };
}

function ctx(now: Date, extra: Partial<Parameters<typeof planNudge>[1]> = {}) {
  return {
    now,
    settings: { ...DEFAULT_SETTINGS, autopilot: true } as NudgeSettings,
    arms: {} as Record<string, ArmStats>,
    rng: mulberry32(42),
    channels: { push: true, email: true },
    ...extra,
  };
}

describe("template library", () => {
  it("has about 25 templates with unique keys and 2-3 variants each", () => {
    expect(NUDGE_TEMPLATES.length).toBeGreaterThanOrEqual(24);
    expect(new Set(NUDGE_TEMPLATES.map((t) => t.key)).size).toBe(NUDGE_TEMPLATES.length);
    for (const t of NUDGE_TEMPLATES) {
      expect(t.variants.length).toBeGreaterThanOrEqual(2);
      expect(t.variants.length).toBeLessThanOrEqual(3);
      expect(t.url.startsWith("/")).toBe(true);
    }
  });

  it("only uses known variables", () => {
    const known = new Set(["first_name", "college", "season", ...Object.keys(SAMPLE_VARS)]);
    for (const t of NUDGE_TEMPLATES) {
      const used = variablesIn(...t.variants.flatMap((v) => [v.title, v.body]), t.email?.subject, t.email?.body, t.email?.heading);
      for (const name of used) expect(known.has(name), `${t.key} uses {{${name}}}`).toBe(true);
    }
  });

  it("renders every variant with sample data and leaves no braces behind", () => {
    for (const t of NUDGE_TEMPLATES) {
      for (const v of t.variants) {
        const r = renderNudge(t, v, SAMPLE_VARS);
        expect(r.title).not.toMatch(/\{\{|\}\}/);
        expect(r.body).not.toMatch(/\{\{|\}\}/);
      }
    }
  });

  it("the 30-day template says the reminders stop", () => {
    const text = TEMPLATE_BY_KEY.inactive_30d.variants.map((v) => `${v.title} ${v.body}`).join(" ");
    expect(text).toMatch(/stop|no more|quiet/i);
  });
});

describe("variable filling", () => {
  it("fills names, counts and fallbacks", () => {
    expect(fillVariables("Hi {{first_name|friend}}, {{new_posts}} at {{college}}", { first_name: "Riya", new_posts: 1200, college: "IIT" })).toBe(
      "Hi Riya, 1,200 at IIT"
    );
    expect(fillVariables("Hi {{first_name|friend}}", {})).toBe("Hi friend");
    expect(fillVariables("At {{college}}", {})).toBe("At your college");
  });

  it("picks singular or plural words", () => {
    expect(fillVariables("{{unread}} {{unread#message#messages}}", { unread: 1 })).toBe("1 message");
    expect(fillVariables("{{unread}} {{unread#message#messages}}", { unread: 3 })).toBe("3 messages");
  });

  it("capitalises a fallback that starts the line", () => {
    const t = TEMPLATE_BY_KEY.inactive_7d;
    const r = renderNudge(t, t.variants[1], { posters: 2 });
    expect(r.title.startsWith("Your college")).toBe(true);
  });

  it("strips control characters from names", () => {
    expect(fillVariables("Hi {{first_name}}", { first_name: "Ri\nya" })).toBe("Hi Ri ya");
  });

  it("leaves email variables for the email renderer to escape", () => {
    expect(fillVariables("{{first_name}} {{new_posts}}", { first_name: "<b>", new_posts: 2 }, ["first_name"])).toBe("{{first_name}} 2");
  });
});

describe("zero-count ineligibility", () => {
  const t = TEMPLATE_BY_KEY.new_posts;
  it("a variant using a count is ineligible at 0 or missing", () => {
    expect(variantEligible(t, t.variants[0], { new_posts: 0 })).toBe(false);
    expect(variantEligible(t, t.variants[0], {})).toBe(false);
    expect(variantEligible(t, t.variants[0], { new_posts: 3 })).toBe(true);
  });

  it("a template with only counted copy is blocked when every count is 0", () => {
    const s = student({ lastSeenAt: new Date(WED_6PM.getTime() - 2 * DAY) }, { new_posts: 0, posters: 0 });
    expect(templateBlocker(t, s, WED_6PM)).toBe("zero_count");
  });

  it("required counts block number-free variants too (no fake 'busy campus')", () => {
    const t3 = TEMPLATE_BY_KEY.inactive_3d;
    const s = student({}, { new_posts: 0 });
    expect(templateBlocker(t3, s, WED_6PM)).toBe("zero_count");
    expect(templateBlocker(t3, student({}, { new_posts: 5 }), WED_6PM)).toBeNull();
  });

  it("planNudge never returns copy with a zero count", () => {
    const s = student({}, { new_posts: 0, posters: 0, new_confessions: 0, unread: 0, notifications: 0 });
    const plan = planNudge(s, ctx(WED_6PM));
    if (plan.ok) expect(`${plan.rendered.title} ${plan.rendered.body}`).not.toMatch(/\b0\b/);
  });
});

describe("quiet hours and windows", () => {
  it("default quiet hours are 22:30 to 08:30 IST", () => {
    expect(isQuietMinute(22 * 60 + 29, DEFAULT_SETTINGS)).toBe(false);
    expect(isQuietMinute(22 * 60 + 30, DEFAULT_SETTINGS)).toBe(true);
    expect(isQuietMinute(3 * 60, DEFAULT_SETTINGS)).toBe(true);
    expect(isQuietMinute(8 * 60 + 30, DEFAULT_SETTINGS)).toBe(false);
  });

  it("nothing goes out at 23:00 or 07:00 IST", () => {
    for (const t of NUDGE_TEMPLATES) {
      expect(windowOpen(t, ist("2026-12-09", 23), DEFAULT_SETTINGS)).toBe(false);
      expect(windowOpen(t, ist("2026-12-09", 7), DEFAULT_SETTINGS)).toBe(false);
    }
  });

  it("streak-at-risk only 19:00 to 22:00 IST, even if quiet hours start earlier", () => {
    const t = TEMPLATE_BY_KEY.streak_at_risk;
    const early: NudgeSettings = { ...DEFAULT_SETTINGS, quietStart: 19 * 60 };
    expect(windowOpen(t, ist("2026-12-09", 18, 59), DEFAULT_SETTINGS)).toBe(false);
    expect(windowOpen(t, ist("2026-12-09", 19), DEFAULT_SETTINGS)).toBe(true);
    expect(windowOpen(t, ist("2026-12-09", 21, 30), early)).toBe(true);
    expect(windowOpen(t, ist("2026-12-09", 22), DEFAULT_SETTINGS)).toBe(false);
  });

  it("weekend templates only on Saturday and Sunday", () => {
    const t = TEMPLATE_BY_KEY.weekend_campus;
    expect(windowOpen(t, ist("2026-12-09", 11), DEFAULT_SETTINGS)).toBe(false);
    expect(windowOpen(t, ist("2026-12-12", 11), DEFAULT_SETTINGS)).toBe(true);
  });
});

describe("frequency caps", () => {
  it("one push a day", () => {
    const h = [{ templateKey: "new_posts", channel: "push" as const, at: new Date(WED_6PM.getTime() - HOUR) }];
    expect(capBlocker(h, "push", WED_6PM)).toBe("push_daily_cap");
    expect(capBlocker(h, "email", WED_6PM)).toBeNull();
  });

  it("three pushes a week", () => {
    const h = [2, 3, 4].map((d) => ({ templateKey: `t${d}`, channel: "push" as const, at: new Date(WED_6PM.getTime() - d * DAY) }));
    expect(capBlocker(h, "push", WED_6PM)).toBe("push_weekly_cap");
    expect(capBlocker(h.slice(0, 2), "push", WED_6PM)).toBeNull();
  });

  it("one email a week", () => {
    const h = [{ templateKey: "x", channel: "email" as const, at: new Date(WED_6PM.getTime() - 6 * DAY) }];
    expect(capBlocker(h, "email", WED_6PM)).toBe("email_weekly_cap");
    const old = [{ templateKey: "x", channel: "email" as const, at: new Date(WED_6PM.getTime() - 8 * DAY) }];
    expect(capBlocker(old, "email", WED_6PM)).toBeNull();
  });

  it("engagement-cron reminders count toward the push cap", () => {
    const s = student({ history: [{ templateKey: "engagement:STREAK_AT_RISK", channel: "push", at: new Date(WED_6PM.getTime() - HOUR) }] }, { new_posts: 5, posters: 3 });
    const plan = planNudge(s, ctx(WED_6PM, { channels: { push: true, email: false } }));
    expect(plan.ok).toBe(false);
  });

  it("falls back to email when push is capped and the template has an email", () => {
    const s = student(
      {
        lastSeenAt: new Date(WED_6PM.getTime() - 8 * DAY),
        history: [{ templateKey: "other", channel: "push", at: new Date(WED_6PM.getTime() - HOUR) }],
      },
      { new_posts: 5, posters: 3, days_away: 8 }
    );
    const plan = planNudge(s, ctx(WED_6PM));
    expect(plan.ok && plan.channel).toBe("email");
  });
});

describe("dedupe, away rule, stop rule, preferences", () => {
  it("the same template is not repeated within 14 days", () => {
    const h = [{ templateKey: "new_posts", channel: "push" as const, at: new Date(WED_6PM.getTime() - 13 * DAY) }];
    expect(isDuplicate(h, "new_posts", WED_6PM)).toBe(true);
    expect(isDuplicate(h, "new_posts", new Date(WED_6PM.getTime() + 2 * DAY))).toBe(false);
  });

  it("missed-you templates wait 20h after the last visit", () => {
    const t = TEMPLATE_BY_KEY.new_posts;
    const recent = student({ lastSeenAt: new Date(WED_6PM.getTime() - 19 * HOUR) }, { new_posts: 5 });
    // away_1_plus needs a whole day anyway; check the explicit rule on a 1-day-away student seen 19h ago is impossible,
    // so check a template whose condition does not need days away.
    expect(templateBlocker(t, recent, WED_6PM)).not.toBeNull();
    const ob = TEMPLATE_BY_KEY.onboarding_unfinished;
    const fresh = student({ onboardingCompleted: false, createdAt: new Date(WED_6PM.getTime() - 3 * DAY), lastSeenAt: new Date(WED_6PM.getTime() - 5 * HOUR) });
    expect(templateBlocker(ob, fresh, WED_6PM)).toBe("seen_recently");
    expect(templateBlocker(ob, { ...fresh, lastSeenAt: new Date(WED_6PM.getTime() - 21 * HOUR) }, WED_6PM)).toBeNull();
  });

  it("stops everything after the 30-day nudge until the student returns", () => {
    const sent = new Date(WED_6PM.getTime() - 3 * DAY);
    const s = student({ lastSeenAt: new Date(WED_6PM.getTime() - 33 * DAY), history: [{ templateKey: "inactive_30d", channel: "push", at: sent }] });
    expect(isStopped(s)).toBe(true);
    expect(planNudge(s, ctx(WED_6PM)).ok).toBe(false);
    expect(isStopped({ ...s, lastSeenAt: new Date(sent.getTime() + HOUR) })).toBe(false);
  });

  it("reminders off means no push; unsubscribed means no email", () => {
    const s = student({ remindersEnabled: false, emailable: false }, { new_posts: 5, posters: 3 });
    const plan = planNudge(s, ctx(WED_6PM));
    expect(plan.ok).toBe(false);
  });

  it("disabled and paused templates are skipped by the autopilot", () => {
    const s = student({}, { new_posts: 5, posters: 3, days_away: 4 });
    const base = planNudge(s, ctx(WED_6PM));
    expect(base.ok).toBe(true);
    if (!base.ok) return;
    const settings = { ...DEFAULT_SETTINGS, disabledTemplates: [base.template.key] };
    const next = planNudge(s, ctx(WED_6PM, { settings }));
    expect(next.ok && next.template.key).not.toBe(base.template.key);
  });

  it("picks the highest-priority eligible template", () => {
    const s = student({ birthdayToday: true, lastSeenAt: new Date(WED_6PM.getTime() - 2 * DAY) }, { new_posts: 5 });
    const plan = planNudge(s, ctx(ist("2026-12-09", 10)));
    expect(plan.ok && plan.template.key).toBe("birthday_self");
  });
});

describe("Thompson sampling", () => {
  it("the seeded RNG is deterministic", () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it("Beta samples stay in [0, 1] and centre on the mean", () => {
    const rng = mulberry32(1);
    let sum = 0;
    for (let i = 0; i < 4000; i++) {
      const x = sampleBeta(3, 7, rng);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(1);
      sum += x;
    }
    expect(sum / 4000).toBeCloseTo(0.3, 1);
  });

  it("is reproducible with the same seed", () => {
    const arms = { [armKey("t", "a")]: { sends: 300, successes: 30 }, [armKey("t", "b")]: { sends: 300, successes: 33 } };
    const run = () => {
      const rng = mulberry32(123);
      return Array.from({ length: 50 }, () => chooseVariant(["a", "b"], arms, "t", rng));
    };
    expect(run()).toEqual(run());
  });

  it("mostly sends the clearly better variant once both are mature", () => {
    const arms = { [armKey("t", "a")]: { sends: 1000, successes: 300 }, [armKey("t", "b")]: { sends: 1000, successes: 100 } };
    const rng = mulberry32(99);
    let a = 0;
    for (let i = 0; i < 1000; i++) if (chooseVariant(["a", "b"], arms, "t", rng) === "a") a++;
    expect(a).toBeGreaterThan(980);
  });

  it("keeps at least 5% for a losing variant until it has 200 sends", () => {
    const arms = { [armKey("t", "a")]: { sends: 1000, successes: 400 }, [armKey("t", "b")]: { sends: 150, successes: 0 } };
    const rng = mulberry32(5);
    let b = 0;
    const n = 20_000;
    for (let i = 0; i < n; i++) if (chooseVariant(["a", "b"], arms, "t", rng) === "b") b++;
    expect(b / n).toBeGreaterThanOrEqual(BANDIT.floor * 0.9);
    // Once it has 200 matured sends it can fall below the floor.
    const mature = { ...arms, [armKey("t", "b")]: { sends: 200, successes: 0 } };
    const rng2 = mulberry32(5);
    let b2 = 0;
    for (let i = 0; i < n; i++) if (chooseVariant(["a", "b"], mature, "t", rng2) === "b") b2++;
    expect(b2 / n).toBeLessThan(0.01);
  });

  it("explores evenly with no data", () => {
    const rng = mulberry32(11);
    const seen = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 3000; i++) seen[chooseVariant(["a", "b", "c"], {}, "t", rng)]++;
    for (const v of Object.values(seen)) expect(v).toBeGreaterThan(800);
  });

  it("posterior mean uses Beta(1,1) priors", () => {
    expect(posteriorMean(undefined)).toBe(0.5);
    expect(posteriorMean({ sends: 8, successes: 2 })).toBeCloseTo(0.3);
  });
});

describe("send-time learning", () => {
  const hist = (peaks: Record<number, number>) => Array.from({ length: 24 }, (_, h) => peaks[h] ?? 0);

  it("finds the busiest hours and needs enough samples", () => {
    expect(preferredHours(hist({ 20: 9, 21: 5, 13: 2 }))).toEqual([20, 21, 13]);
    expect(preferredHours(hist({ 20: 2 }))).toBeNull();
  });

  it("sends in the student's usual hours, plus or minus one", () => {
    const user = hist({ 20: 10 });
    const allowed = [17, 18, 19, 20];
    expect(sendTimeOk(19, allowed, user)).toBe(true);
    expect(sendTimeOk(17, allowed, user)).toBe(false);
  });

  it("falls back to the global best hours, then to any window hour", () => {
    const global = hist({ 12: 50, 13: 40 });
    expect(sendTimeOk(12, [10, 11, 12, 13, 14, 15, 16], undefined, global)).toBe(true);
    expect(sendTimeOk(16, [10, 11, 12, 13, 14, 15, 16], undefined, global)).toBe(false);
    // Only active at 2am: no overlap with the window, so any window hour is fine.
    expect(sendTimeOk(18, [17, 18, 19, 20], hist({ 2: 30 }))).toBe(true);
    expect(sendTimeOk(18, [17, 18], undefined, undefined)).toBe(true);
  });
});

describe("trigger pruning", () => {
  const base = { templateKey: "t", baselineSends: 1000, baselineReturns: 200 };
  it("pauses when return rate drops below baseline and unsubs exceed 1% over 300+ sends", () => {
    expect(shouldPauseTrigger({ ...base, recentSends: 400, recentReturns: 40, recentUnsubs: 6 }, 0.2).pause).toBe(true);
  });
  it("needs at least 300 sends", () => {
    expect(shouldPauseTrigger({ ...base, recentSends: 299, recentReturns: 0, recentUnsubs: 50 }, 0.2).pause).toBe(false);
  });
  it("needs both a worse return rate and high unsubs", () => {
    expect(shouldPauseTrigger({ ...base, recentSends: 400, recentReturns: 100, recentUnsubs: 10 }, 0.2).pause).toBe(false);
    expect(shouldPauseTrigger({ ...base, recentSends: 400, recentReturns: 40, recentUnsubs: 4 }, 0.2).pause).toBe(false);
  });
  it("uses the global rate when the trigger has no baseline", () => {
    const h = { templateKey: "t", baselineSends: 0, baselineReturns: 0, recentSends: 400, recentReturns: 40, recentUnsubs: 8 };
    expect(shouldPauseTrigger(h, 0.2).pause).toBe(true);
    expect(shouldPauseTrigger(h, 0.05).pause).toBe(false);
  });
});

describe("settings", () => {
  it("defaults to autopilot off with 500 push and 200 email caps", () => {
    const s = normalizeSettings({});
    expect(s.autopilot).toBe(false);
    expect(s.pushDailyCap).toBe(500);
    expect(s.emailDailyCap).toBe(200);
    expect(s.quietStart).toBe(22 * 60 + 30);
    expect(s.quietEnd).toBe(8 * 60 + 30);
  });
  it("parses clock strings and drops unknown templates", () => {
    const s = normalizeSettings({ quietStart: "23:00", quietEnd: "07:15", disabledTemplates: ["new_posts", "nope"], pushDailyCap: -3 });
    expect(s.quietStart).toBe(23 * 60);
    expect(s.quietEnd).toBe(7 * 60 + 15);
    expect(s.disabledTemplates).toEqual(["new_posts"]);
    expect(s.pushDailyCap).toBe(0);
  });
});
