export type Vote = "UP" | "DOWN" | null;
export type VoteAction = "UPVOTE" | "DOWNVOTE" | "UNDO_UPVOTE" | "UNDO_DOWNVOTE";

export interface VoteState {
  upvotes: number;
  downvotes: number;
  userVote: Vote;
}

/** What a tap on a vote button does: votes, switches sides, or takes the same vote back. */
export function applyVote(before: VoteState, tapped: "UP" | "DOWN"): VoteState & { action: VoteAction } {
  const isUndo = before.userVote === tapped;
  const userVote = isUndo ? null : tapped;
  const count = (side: "UP" | "DOWN", votes: number) =>
    Math.max(0, votes - Number(before.userVote === side) + Number(userVote === side));
  const action = tapped === "UP" ? "UPVOTE" : "DOWNVOTE";
  return {
    upvotes: count("UP", before.upvotes),
    downvotes: count("DOWN", before.downvotes),
    userVote,
    action: isUndo ? `UNDO_${action}` : action,
  };
}

/** True when the server took the vote. */
export async function sendVote(resourceId: string, action: VoteAction): Promise<boolean> {
  try {
    const res = await fetch(`/api/academics/${resourceId}/analytics`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
