import "server-only";

import { type AskOutcome, askBuddy } from "./model";
import type { ChainStep } from "@/lib/ai-buddy/chain";
import type { BuddyContext, BuddyMode } from "./request";
import { dailyBudgetUsd } from "./settings";
import { getBuddySettings, getUsageForDay, recordModelCall, recordUsage } from "./store";

/** askBuddy() wired to the real usage table, budget and admin provider order. */
export async function askLoopy(input: {
  mode: BuddyMode;
  context: BuddyContext;
  text: string;
  maxChars?: number;
  chain?: ChainStep[];
  system?: string;
}): Promise<AskOutcome> {
  const settings = await getBuddySettings();
  return askBuddy(
    { ...input, chain: input.chain ?? settings.chain },
    {
      spentToday: async () => (await getUsageForDay()).costUsd,
      budgetUsd: dailyBudgetUsd(),
      recordUsage: (usage, cost) => recordUsage(usage, cost),
      recordCall: (attempt) => recordModelCall(attempt),
    }
  );
}

/** One line for the admin log: which models were tried and why they failed. */
export function describeAttempts(outcome: AskOutcome): string {
  const tried = outcome.attempts
    .map((a) => `${a.provider}/${a.model} ${a.latencyMs}ms${a.ok ? " ok" : `: ${a.reason}`}`)
    .join("; ");
  if (outcome.ok) return tried;
  return `${outcome.reason}${tried ? ` (${tried})` : ""}`;
}
