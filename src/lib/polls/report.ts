/** Groups poll runs by bank poll (Telegram and app side by side) and builds the CSV export. Pure. */

import { type BankPoll, bankPoll, type PollKind } from "./bank";

export interface PollRunRow {
  bankId: string;
  platform: "telegram" | "app";
  optionCounts: Array<{ text: string; votes: number }>;
  totalVoters: number;
  postedAt: Date;
  closedAt: Date | null;
}

export interface PollReportRow {
  poll: BankPoll;
  telegram: PollRunRow | null;
  app: PollRunRow | null;
  totalVoters: number;
  lastPostedAt: Date;
}

const KIND_ORDER: Record<PollKind, number> = { research: 0, study: 1, fun: 2 };

/** Latest run per platform for each bank poll. Product research first, then newest. */
export function buildPollReport(runs: PollRunRow[]): PollReportRow[] {
  const byBank = new Map<string, PollReportRow>();
  for (const run of runs) {
    const poll = bankPoll(run.bankId);
    if (!poll) continue;
    const row = byBank.get(run.bankId) ?? { poll, telegram: null, app: null, totalVoters: 0, lastPostedAt: run.postedAt };
    const current = row[run.platform];
    if (!current || current.postedAt < run.postedAt) row[run.platform] = run;
    if (run.postedAt > row.lastPostedAt) row.lastPostedAt = run.postedAt;
    row.totalVoters = (row.telegram?.totalVoters ?? 0) + (row.app?.totalVoters ?? 0);
    byBank.set(run.bankId, row);
  }
  return [...byBank.values()].sort(
    (a, b) => KIND_ORDER[a.poll.kind] - KIND_ORDER[b.poll.kind] || b.lastPostedAt.getTime() - a.lastPostedAt.getTime()
  );
}

function csvCell(value: string | number): string {
  const s = String(value);
  // Quote everything with separators/quotes; neutralise spreadsheet formulas.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** One line per option: poll, kind, option, telegram votes, app votes, total. */
export function pollReportCsv(rows: PollReportRow[]): string {
  const lines = [["bank_id", "kind", "question", "option", "telegram_votes", "app_votes", "total_votes"].join(",")];
  for (const row of rows) {
    for (const option of row.poll.options) {
      const tg = row.telegram?.optionCounts.find((o) => o.text === option)?.votes ?? 0;
      const app = row.app?.optionCounts.find((o) => o.text === option)?.votes ?? 0;
      lines.push([row.poll.id, row.poll.kind, row.poll.question, option, tg, app, tg + app].map(csvCell).join(","));
    }
  }
  return `${lines.join("\n")}\n`;
}
