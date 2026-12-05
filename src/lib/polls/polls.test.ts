import { describe, expect, it } from "vitest";
import { POLL_BANK, pollsFor } from "./bank";
import { chooseSlot, istDateOf, istHourOf, pickPoll, POLL_HOURS, type SlotStat, scheduledAt, slotScore } from "./learning";
import { buildPollReport, pollReportCsv } from "./report";

const seq = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};

describe("poll bank", () => {
  it("has about 60 valid Telegram-safe polls with unique ids", () => {
    expect(POLL_BANK.length).toBeGreaterThanOrEqual(55);
    expect(new Set(POLL_BANK.map((p) => p.id)).size).toBe(POLL_BANK.length);
    for (const p of POLL_BANK) {
      expect(p.question.length).toBeLessThanOrEqual(300);
      expect(p.options.length).toBeGreaterThanOrEqual(2);
      expect(p.options.length).toBeLessThanOrEqual(10);
      for (const o of p.options) expect(o.length).toBeLessThanOrEqual(100);
    }
    expect(POLL_BANK.some((p) => p.kind === "research")).toBe(true);
    expect(pollsFor("app").every((p) => p.target !== "telegram")).toBe(true);
  });
});

describe("epsilon-greedy learner", () => {
  const stats: SlotStat[] = [
    { kind: "fun", hour: 13, platform: "telegram", polls: 4, votes: 40 },
    { kind: "research", hour: 20, platform: "telegram", polls: 2, votes: 60 },
    { kind: "study", hour: 11, platform: "app", polls: 1, votes: 500 },
  ];

  it("exploits the best votes-per-poll slot 80% of the time", () => {
    expect(chooseSlot(stats, "telegram", seq(0.5))).toEqual({ kind: "research", hour: 20, explored: false });
    expect(slotScore(stats, "telegram", "fun", 13)).toBe(10);
  });

  it("explores a random slot 20% of the time or with no data", () => {
    const c = chooseSlot(stats, "telegram", seq(0.1, 0.0, 0.99));
    expect(c.explored).toBe(true);
    expect(c.kind).toBe("fun");
    expect(c.hour).toBe(POLL_HOURS.at(-1));
    expect(chooseSlot([], "app", seq(0.9, 0.5, 0.5)).explored).toBe(true);
  });

  it("keeps platforms apart", () => {
    expect(chooseSlot(stats, "app", seq(0.5))).toEqual({ kind: "study", hour: 11, explored: false });
  });

  it("never repeats a poll within 60 days and falls back to other kinds", () => {
    const research = pollsFor("telegram").filter((p) => p.kind === "research").map((p) => p.id);
    const picked = pickPoll("telegram", "research", new Set(research.slice(1)), seq(0));
    expect(picked?.id).toBe(research[0]);
    const other = pickPoll("telegram", "research", new Set(research), seq(0));
    expect(other?.kind).not.toBe("research");
    expect(pickPoll("telegram", "fun", new Set(POLL_BANK.map((p) => p.id)), seq(0))).toBeNull();
  });

  it("schedules between 11:00 and 21:30 IST", () => {
    for (const hour of POLL_HOURS) {
      for (const r of [0, 0.5, 0.999]) {
        const at = scheduledAt("2026-12-05", hour, seq(r));
        const ist = new Date(at.getTime() + 330 * 60000);
        const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
        expect(minutes).toBeGreaterThanOrEqual(11 * 60);
        expect(minutes).toBeLessThanOrEqual(21 * 60 + 30);
        expect(istDateOf(at)).toBe("2026-12-05");
        expect(istHourOf(at)).toBe(hour);
      }
    }
  });
});

describe("poll report", () => {
  it("puts research first, pairs platforms and exports safe CSV", () => {
    const research = POLL_BANK.find((p) => p.kind === "research")!;
    const fun = POLL_BANK.find((p) => p.kind === "fun")!;
    const rows = buildPollReport([
      { bankId: fun.id, platform: "telegram", optionCounts: fun.options.map((t) => ({ text: t, votes: 1 })), totalVoters: 4, postedAt: new Date(2), closedAt: null },
      { bankId: research.id, platform: "telegram", optionCounts: research.options.map((t, i) => ({ text: t, votes: i })), totalVoters: 6, postedAt: new Date(1), closedAt: new Date(3) },
      { bankId: research.id, platform: "app", optionCounts: research.options.map((t) => ({ text: t, votes: 2 })), totalVoters: 8, postedAt: new Date(1), closedAt: null },
      { bankId: "missing", platform: "app", optionCounts: [], totalVoters: 1, postedAt: new Date(1), closedAt: null },
    ]);
    expect(rows.map((r) => r.poll.id)).toEqual([research.id, fun.id]);
    expect(rows[0].totalVoters).toBe(14);
    const csv = pollReportCsv(rows);
    expect(csv.split("\n")[0]).toBe("bank_id,kind,question,option,telegram_votes,app_votes,total_votes");
    expect(csv).toContain(`${research.id},research,`);
    expect(csv.split("\n").length).toBe(1 + research.options.length + fun.options.length + 1);
  });
});
