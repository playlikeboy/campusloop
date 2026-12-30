import { clampText } from "@/lib/seo/describe";
import type { PollTally } from "./result";

const MAX_LEADER_CHARS = 48;

/**
 * The big line on a result image: who is ahead and by how many votes, or that
 * it is a tie. It compares votes, not rounded percentages, so 201 to 200 is a
 * lead of one vote and not a tie at 50%. Null when nobody has voted.
 */
export function pollHeadline(options: readonly PollTally[]): string | null {
  const ranked = [...options].sort((a, b) => b.votes - a.votes);
  const [first, second] = ranked;
  if (!first || first.votes === 0) return null;
  const lead = first.votes - (second?.votes ?? 0);
  if (lead === 0) return options.length === 2 ? "It's a tie" : "It's a tie at the top";
  return `${clampText(first.label, MAX_LEADER_CHARS)} is ahead by ${lead} ${lead === 1 ? "vote" : "votes"}`;
}
