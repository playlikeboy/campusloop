/** Poll arithmetic shared by the poll on screen and its result image. No imports: every feed loads it. */

/**
 * Votes needed before a result can be shared. A percentage of one or two votes
 * means nothing, and it could tell people how one person voted.
 */
export const MIN_SHARE_VOTES = 3;

export interface PollTally {
  label: string;
  votes: number;
}

export function pollTotal(options: readonly { votes: number }[]): number {
  return options.reduce((sum, option) => sum + option.votes, 0);
}

/** Whole percent of the votes, 0 when nobody has voted. */
export function pollPercent(votes: number, total: number): number {
  return total > 0 ? Math.round((votes / total) * 100) : 0;
}

/** Results are for people who voted and for the writer, once enough people have voted. */
export function canSharePollResult({
  total,
  hasVoted,
  isWriter,
}: {
  total: number;
  hasVoted: boolean;
  isWriter: boolean;
}): boolean {
  return total >= MIN_SHARE_VOTES && (hasVoted || isWriter);
}
